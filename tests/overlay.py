"""Test portable VLC output and the loopback Cast receiver. No TV needed."""
from pathlib import Path
import os
import subprocess as sp
import shutil
import tempfile
import sys

root = Path(__file__).resolve().parents[1]
ff = root / "tools/ffmpeg.exe"
if not ff.is_file():
    raise SystemExit("Install FFmpeg or see README for the local test dependency.")
vlc = root / "runtime/vlc.exe"
assert (vlc.parent / "portable").is_dir()
native = "--native" in sys.argv
installed = "--installed" in sys.argv
if installed:
    os.environ["SUBCAST_TEST_INSTALLED"] = "1"
    os.environ.pop("SUBCAST_BASE", None)
env = dict(os.environ, VLC_PLUGIN_PATH=str(root / "plugin") if native else "")
chain = "subcast" if native else "transcode{vcodec=h264,venc=x264{preset=veryfast,tune=zerolatency,profile=main,keyint=60},vb=6000,soverlay}"
(root / "test-output").mkdir(exist_ok=True)
work = Path(tempfile.mkdtemp(dir=root / "test-output"))
print(work, flush=True)

def ffmpeg(*args):
    return sp.check_output([ff, "-loglevel", "error", *args], cwd=work, timeout=30)

ffmpeg("-f", "lavfi", "-i", "color=c=black:s=640x360:r=25:d=7",
       "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "7",
       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "blank.mp4")
(work / "captions.srt").write_text(
    "1\n00:00:02,000 --> 00:00:05,000\nSubCast test 123\n\n", encoding="utf-8")
ffmpeg("-i", "blank.mp4", "-i", "captions.srt", "-map", "0", "-map", "1",
       "-c", "copy", "-disposition:s:0", "default", "embedded.mkv")
shutil.copyfile(work/"blank.mp4", work/"matched.mp4")
shutil.copyfile(work/"captions.srt", work/"matched.srt")
intf = vlc.parent / "portable/lua/intf"
intf.mkdir(parents=True, exist_ok=True)
shutil.copyfile(root/"tests/check.lua", intf/"subcast_check.lua")
env["SUBCAST_TEST_PATH"] = str(work/"Čas [test], it's here.srt")
shutil.copyfile(work/"captions.srt", env["SUBCAST_TEST_PATH"])

def verify(case, output):
    frames = ffmpeg("-i", output, "-an", "-sn", "-vf", "fps=2,scale=640:360", "-pix_fmt",
                    "gray", "-f", "rawvideo", "-")
    size = 640 * 360
    white = [sum(x > 160 for x in frames[i:i+size]) for i in range(0, len(frames), size)]
    print(case, white, flush=True)
    assert len(white) >= 12 and not any(white[:2] + white[-2:])
    if case == "control":
        assert not any(white)
    else:
        assert all(x > 60 for x in white[5:9])
    ffmpeg("-i", output, "-map", "0:a:0", "-f", "null", "-")
    ffmpeg("-i", output, "-ss", "3", "-frames:v", "1", case+".png")

for case, source, options in [
    ("external", "blank.mp4", ["--sub-file=" + str(work / "captions.srt")]),
    ("embedded", "embedded.mkv", ["--sub-track=0"]),
    ("control", "blank.mp4", []),
    ("lua-manual", "blank.mp4", []),
    ("lua-embedded", "embedded.mkv", ["--sub-track=0"]),
    ("lua-matched", "matched.mp4", ["--sub-track=0"]),
]:
    output = case + ".ts"
    mode = ["-I", "dummy", "--no-sub-autodetect-file",
            "--sout=#"+chain+":std{access=file,mux=ts,dst="+output+"}"]
    if case.startswith("lua-"):
        env["SUBCAST_TEST_CASE"] = case[4:]
        mode = ["-I", "luaintf", "--lua-intf=subcast_check", "--vout=dummy", "--aout=dummy"]
    launcher = ["node", root/"src/launch.cjs"] if case.startswith("lua-") and not installed else [vlc]
    result = sp.run([*launcher, *mode, "--ignore-config", "--no-one-instance",
                     "--no-one-instance-when-started-from-file", "--no-qt-privacy-ask",
                     "--no-qt-updates-notif", "--sout-spu", "--no-metadata-network-access",
                     "--play-and-exit", "--file-logging", "-vvv", "--logfile="+case+".log",
                     *options, source], cwd=work, env=env, timeout=35,
                     creationflags=sp.CREATE_NO_WINDOW)
    result.check_returncode()
    verify(case, output)

import receiver
for source, case in [("embedded.mkv","cast-embedded"), ("matched.mp4","cast-matched"),
                     ("blank.mp4","cast-added")]:
    receiver.run(root, work, source, case)
    verify(case, case+".mkv")
