"""Local-only Cast protocol fixture. Never connects to a real device."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
import os
import socket
import ssl
import struct
import subprocess as sp
import tempfile
from urllib.parse import urlsplit
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID


def tls(folder):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(1)
            .not_valid_before(now - timedelta(minutes=5))
            .not_valid_after(now + timedelta(hours=1)).sign(key, hashes.SHA256()))
    pem = folder / "test.pem"
    pem.write_bytes(cert.public_bytes(serialization.Encoding.PEM) +
                    key.private_bytes(serialization.Encoding.PEM,
                                      serialization.PrivateFormat.PKCS8,
                                      serialization.NoEncryption()))
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(pem)
    pem.unlink()
    return ctx


# Only the two protobuf field types used by CastMessage.
def varint(number):
    if number < 128:
        return bytes([number])
    return bytes([128 | (number & 127)]) + varint(number >> 7)


def field(index, data):
    return bytes([index*8 + 2]) + varint(len(data)) + data


def decode(data):
    it = iter(data)

    def number(n):
        return n if n < 128 else (n & 127) + (number(next(it)) << 7)

    fields = {}
    for tag in it:
        n = number(next(it))
        fields[tag >> 3] = bytes(next(it) for _ in range(n)) if tag & 2 else n
    return fields


def capture(target, work, case, stage):
    client = http.client.HTTPConnection("127.0.0.1", target.port, timeout=15)
    try:
        client.request("GET", target.path)
        result = client.getresponse()
        assert result.status == 200, (result.status, result.getheader("Server"), target.path)
        seeking = case == "seek-matched"
        with (work / (case + (str(stage) if seeking else "") + ".mkv")).open("wb") as out:
            while data := result.read1(65536):
                out.write(data)
                if seeking and out.tell() > 80000:
                    marker = work / (case + str(stage) + ".ready")
                    if not marker.exists():
                        marker.touch()
                    if stage == 4 and out.tell() >= 524288:
                        break
    finally:
        client.close()


def receive(conn, work, case, pool):
    stream = conn.makefile("rb")
    stage = 0
    captures = []
    for _ in range(40):
        size, = struct.unpack(">I", stream.read(4))
        assert size < 65536
        fields = decode(stream.read(size))
        ns = fields[4]
        msg = json.loads(fields.get(6, b"{}"))
        kind = msg.get("type")
        response = {"requestId": msg.get("requestId", 0)}
        header = b"\x08\0" + field(2, fields[3]) + field(3, fields[2]) + field(4, ns)
        if ns.endswith(b".deviceauth"):
            # Stub fields for the loopback test receiver.
            conn.sendall(frame(header + b"\x28\1" + field(7, field(2, field(1,b"") + field(2,b"")))))
            continue
        if kind == "GET_STATUS" and ns.endswith(b".receiver"):
            response.update(type="RECEIVER_STATUS", status={"applications": [
                {"appId": "CC1AD845", "transportId": "local-test", "sessionId": "test"}]})
        elif kind == "PING":
            response.update(type="PONG")
        elif kind == "STOP" and ns.endswith(b".media"):
            response.update(type="MEDIA_STATUS", status=[{
                "mediaSessionId": 1, "playerState": "IDLE", "idleReason": "CANCELLED"}])
        elif kind == "LOAD":
            target = urlsplit(msg["media"]["contentId"])
            assert target.hostname == "127.0.0.1" and target.path.startswith("/chromecast/")
            print("LOAD", msg["media"]["contentType"], flush=True)
            if msg["media"]["contentType"].startswith("audio/"):
                assert case != "cast-added", "External SRT stream started with audio only"
                continue  # VLC may replace a provisional audio-only URL.
            response.update(type="MEDIA_STATUS", status=[{
                "mediaSessionId": 1, "playerState": "PLAYING", "currentTime": 0.0,
                "playbackRate": 1}])
        else:
            continue
        conn.sendall(frame(header + b"\x28\0" + field(6, json.dumps(response).encode())))
        if kind == "LOAD":
            stage += 1
            # Keep answering Cast heartbeats while the video is streaming.
            captures.append(pool.submit(capture, target, work, case, stage))
            if case == "seek-matched" and stage < 4:
                continue
            for future in captures:
                future.result(timeout=20)
            return
    raise RuntimeError("No media load")


def frame(data):
    return struct.pack(">I", len(data)) + data


def run(root, work, source, case):
    context = tls(work)
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen(1)
        server.settimeout(15)
        env = dict(os.environ, VLC_PLUGIN_PATH="", SUBCAST_TEST_CASE=case,
                   SUBCAST_TEST_PORT=str(server.getsockname()[1]),
                   SUBCAST_TEST_DIR=str(work),
                   SUBCAST_TEST_PATH=str(work/"captions.srt"))
        if case == "cast-added":
            saved = work / "Example.Movie.2.eng-en.srt"
            saved.write_bytes((work / "captions.srt").read_bytes())
            (work / "vlc-qt-interface.ini").write_text(
                f"filedialog-path=@Variant(\\0\\x11{saved.as_uri()})\n", encoding="utf-8")
        player = [root/"runtime/vlc.exe"] if env.get("SUBCAST_TEST_INSTALLED") else ["node", root/"src/launch.cjs"]
        args = [*player, "--ignore-config", "--no-one-instance",
                "--no-metadata-network-access", "--file-logging", "-vvv",
                "--logfile="+case+".log", "-I", "luaintf", "--lua-intf=subcast_check",
                "--vout=dummy", "--aout=dummy", "--play-and-exit", "--sub-track=0", source]
        if case == "sample-matched":
            args.append(":start-paused")
        process = sp.Popen(args, cwd=work, env=env, creationflags=sp.CREATE_NO_WINDOW)
        try:
            raw, _ = server.accept()
            raw.settimeout(25)
            with context.wrap_socket(raw, server_side=True) as conn, ThreadPoolExecutor(4) as pool:
                receive(conn, work, case, pool)
        finally:
            try:
                process.wait(timeout=3)
            except sp.TimeoutExpired:
                process.kill()
                process.wait()
