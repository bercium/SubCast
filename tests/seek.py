"""Exercise VLC's actual time and position inputs during a loopback Cast."""
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tempfile
import receiver

root = Path(__file__).resolve().parents[1]
(root/"test-output").mkdir(exist_ok=True)
(root/"runtime/portable/lua/intf").mkdir(exist_ok=True, parents=True)
work = Path(tempfile.mkdtemp(dir=root/"test-output"))
print(work, flush=True)
if "--installed" in sys.argv:
    os.environ["SUBCAST_TEST_INSTALLED"] = "1"
    os.environ.pop("SUBCAST_BASE", None)
shutil.copyfile(root/"tests/check.lua", root/"runtime/portable/lua/intf/subcast_check.lua")
ff = root / "tools/ffmpeg.exe"
def ffmpeg(*args):
    return sp.check_output([ff,"-v","error",*args],cwd=work,timeout=35)

ffmpeg("-f","lavfi","-i","color=black:s=640x360:r=25:d=160[base];"
       "testsrc2=s=640x120:r=25:d=160,noise=alls=28:allf=t[strip];"
       "[base][strip]overlay=0:70",
       "-f","lavfi","-i","sine=440:r=48000:d=160",
       "-vf","drawbox=x=0:y=0:w=100:h=60:c=white:t=fill:enable='between(t,55,80)',"
             "drawbox=x=500:y=0:w=100:h=60:c=white:t=fill:enable='between(t,12,25)'",
       "-c:v","libx264","-preset","ultrafast","-c:a","aac","jump.mp4")
(work/"jump.srt").write_text("1\n00:01:06,000 --> 00:01:09,000\nTiming check\n\n"
                             "2\n00:01:19,000 --> 00:01:21,000\nLive update\n\n", encoding="utf-8")
receiver.run(root, work, "jump.mp4", "seek-matched")

# White blocks at the top distinguish the middle from the earlier scene.
# Count bright bottom pixels separately to measure the burned-in SRT.
size = 320*180
for stage, markers in enumerate([(False, False), (True, False),
                                 (False, True), (True, False)], 1):
    clip = f"seek-matched{stage}.mkv"
    frames = ffmpeg("-i",clip,"-t","19" if stage==2 else "5","-vf","fps=4,scale=320:180",
                    "-an","-pix_fmt","gray","-f","rawvideo","-")
    assert len(frames) >= 16*size, stage
    assert (frames[320*15+10]>150, frames[320*15+255]>150)==markers, stage
    caption = [max(frames[i+320*100:i+size])>150 for i in range(0,len(frames),size)]
    if stage in (2,4):
        first = caption.index(True)/4
        expected = 3 if stage==2 else 1
        print("Stage",stage,"caption appears at",first,"s",flush=True)
        assert abs(first-expected)<=0.25
        if stage==2:
            second = caption.index(True, 32)/4
            # A negative native delay can shift VLC's outgoing A/V clock.
            # Measure against the video itself. The marker ends at 80s.
            marker_end = next(i/4 for i in range(len(frames)//size)
                              if frames[i*size+320*15+10] < 100)
            print("Updated cue precedes 80s marker end by", marker_end-second, "s", flush=True)
            assert abs(marker_end-second-2)<=0.25
    else:
        assert not any(caption)
    samples = ffmpeg("-i",clip,"-t","4","-vn","-ac","1","-ar","16000","-f","s16le","-")
    assert len(samples)>120000 and max(memoryview(samples).cast("h"))>500
log = (work/"seek-matched.log").read_text(errors="replace")
assert "could not write frame" not in log and "SUBCAST TEST failed" not in log
assert "paused state" not in log and log.count("Loading content")==4
print("Forward, delay update, backward and timed jump passed with audio.")
