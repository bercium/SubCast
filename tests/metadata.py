"""Verify VLC 3 actually publishes metadata events throughout an HLS input."""
import ctypes as c
import os
from pathlib import Path
import subprocess as sp
import tempfile
import time
from urllib.parse import urlencode, urljoin
from urllib.request import build_opener, ProxyHandler

root = Path(__file__).resolve().parents[1]
(root/"test-output").mkdir(exist_ok=True)
work = Path(tempfile.mkdtemp(dir=root/"test-output"))
video, sub = work/"source.mp4", work/"source.srt"
sub.write_text("1\n00:00:02,000 --> 00:00:04,000\nTiming\n\n")
sp.run([root/"tools/ffmpeg.exe", "-loglevel","error","-f","lavfi","-i",
        "color=black:s=320x180:r=25:d=18","-c:v","libx264",video], check=True)
endpoint = sp.check_output(["node",root/"src/launch.cjs","--serve"],
                           env=dict(os.environ,SUBCAST_TEST_INSTALLED="1")).decode()
assert endpoint.startswith("http://127.0.0.1:")
query = urlencode(dict(video=video,sub=sub,audio=0,start=0,length=18000))
with build_opener(ProxyHandler({})).open(endpoint+"?"+query,timeout=5) as response:
    url = urljoin(endpoint,response.read().decode())
assert url.startswith("http://127.0.0.1:")
os.environ["VLC_PLUGIN_PATH"] = ""
vlc = c.CDLL(str(root/"runtime/libvlc.dll"))
ptr, string, integer = c.c_void_p, c.c_char_p, c.c_int
def api(name, result, *args):
    fn = getattr(vlc,"libvlc_"+name)
    fn.restype = result
    fn.argtypes = args
    return fn

options = [b"--ignore-config", b"--no-metadata-network-access", b"--vout=dummy",
           b"--aout=dummy", b"--no-video-title-show", b"--quiet"]
instance = api("new",ptr,integer,c.POINTER(string))(len(options),(string*len(options))(*options))
assert instance
media = api("media_new_location",ptr,ptr,string)(instance,url.encode())
assert media
events = api("media_event_manager",ptr,ptr)(media)
player = api("media_player_new_from_media",ptr,ptr)(media)
assert events and player
observed = []
@c.CFUNCTYPE(None,ptr,ptr)
def changed(event, data):
    observed.append(round(time.monotonic()-started,2))

started = time.monotonic()
assert api("event_attach",integer,ptr,integer,ptr,ptr)(events,0,changed,None)==0
try:
    api("media_set_meta",None,ptr,integer,string)(media,15,b"")
    observed.clear()
    assert api("media_player_play",integer,ptr)(player)==0
    for _ in range(160):
        time.sleep(0.1)
        if len(observed)>=4 and observed[-1]-observed[0]>4:
            break
    print("VLC metadata events (seconds)",observed)
    assert len(observed)>=4 and observed[-1]-observed[0]>4
finally:
    api("event_detach",None,ptr,integer,ptr,ptr)(events,0,changed,None)
    api("media_player_stop",None,ptr)(player)
    api("media_player_release",None,ptr)(player)
    api("media_release",None,ptr)(media)
    api("release",None,ptr)(instance)
