-- Run inside portable VLC, using real input/playlist APIs and a local file sink.
local function test()
    local installed = os.getenv("SUBCAST_TEST_INSTALLED")
    local script = (installed and package.config:sub(1,1) == "\\" and (os.getenv("APPDATA") .. "/vlc") or vlc.config.userdatadir())
        .. "/lua/extensions/subcast.lua"
    -- The View menu runs the script and descriptor in an empty Lua state.
    -- Test that before exercising activation in the normal VLC environment.
    local scan = {}
    local chunk = assert(loadfile(script, "t", scan))
    if setfenv then setfenv(chunk, scan) end
    chunk()
    assert(scan.descriptor().shortdesc == "SubCast - Cast with subtitles")
    dofile(script)
    assert(descriptor().title:match("SubCast"))
    local case = os.getenv("SUBCAST_TEST_CASE")
    if case == "desktop" then
        -- Use VLC's real Lua API and fetch two sections over loopback. Never
        -- enqueue the Cast item or start receiver discovery in this test.
        for n=1,100 do
            if vlc.object.input() and (vlc.var.get(vlc.object.input(),"length") or 0)>0 then break end
            vlc.misc.mwait(vlc.misc.mdate()+50000)
        end
        local sub = assert(os.getenv("SUBCAST_TEST_PATH"))
        assert(matching_srt() == sub)
        local item, reason = subcast_item("127.0.0.1", 8009, sub, 0)
        assert(item, reason)
        local base = assert(item.path:match("^(http://127%.0%.0%.1:%d+/%x+/)movie%.m3u8$"))
        assert(item.options[#item.options] == "sub-file=" .. vlc.config.userdatadir() .. "/subcast/src/timing.srt")
        for _, name in ipairs({"0.ts", "3200.ts"}) do
            if name == "3200.ts" then
                assert(assert(vlc.stream(base .. "delay?ms=5000")):read(32) == "5000,0")
            end
            local stream = assert(vlc.stream(base .. name))
            local out = assert(io.open(os.getenv("SUBCAST_TEST_DIR") .. "/" .. name, "wb"))
            while true do
                local data = stream:read(32768)
                if not data or data == "" then break end
                out:write(data)
            end
            out:close()
        end
        vlc.misc.quit()
        return
    end
    local added = case == "cast-added"
    local attached = false
    for n=1,60 do
        vlc.misc.mwait(vlc.misc.mdate() + 50000)
        if added and not attached and vlc.object.input() and vlc.var.get(vlc.object.input(),"audio-es") >= 0 then
            vlc.input.add_subtitle(os.getenv("SUBCAST_TEST_PATH"), true)
            attached = true
        end
        if vlc.object.input() and vlc.var.get(vlc.object.input(),"audio-es") >= 0
            and (case == "manual" or vlc.var.get(vlc.object.input(),"spu-es") >= 0) then break end
    end
    if added then
        local input = vlc.object.input()
        local sub = vlc.var.get(input, "spu-es")
        vlc.msg.info("SUBCAST TEST selected " .. sub .. " audio " .. vlc.var.get(input, "audio-es") ..
                     " sub-file length " .. #(vlc.var.get(input, "sub-file") or ""))
        assert(sub >= 0)
        local original_item, original_dir = vlc.input.item, vlc.config.configdir
        local folder = os.getenv("SUBCAST_TEST_DIR")
        vlc.config.configdir = function() return folder end
        local title = "Example Movie 2.1080p.mp4"
        vlc.input.item = function()
            return {uri=function() return vlc.strings.make_uri(folder .. "\\" .. title) end}
        end
        assert(matching_srt() == folder .. "\\Example.Movie.2.eng-en.srt", "Missing saved SRT suggestion")
        title = "Example Movie 20.mp4"
        assert(matching_srt() == "", "Suggested an unrelated SRT")
        vlc.input.item, vlc.config.configdir = original_item, original_dir
    end
    assert(not subcast_item("invalid", 8009, ""))
    -- Keep discovery and the interactive file dialog out of automated tests.
    local port = tonumber(os.getenv("SUBCAST_TEST_PORT"))
    local original_popen, original_open = io.popen, vlc.io.open
    local function receivers()
        return {read=function() return "127.0.0.1\t" .. (port or 8009) .. "\tTest" end, close=function() end}
    end
    vlc.io.open = function(name, mode)
        if name:match("subcast%-tvs%.tsv$") then return receivers() end
        return original_open(name, mode)
    end
    io.popen = function(command, mode)
        if command:match("discover%.cjs") then
            return receivers()
        elseif command:match("%-%-pick") then
            local lines = {"", os.getenv("SUBCAST_TEST_PATH")}
            return {lines=function() return function() return table.remove(lines, 1) end end,
                    close=function() end}
        end
        return original_popen(command, mode)
    end
    local choices, choose, chosen, offset, target = 0
    local buttons = {}
    local widget = {clear=function() choices = 0 end, set_text=function() end,
                    get_value=function() return 1 end, get_text=function() return "" end,
                    add_value=function() choices = choices + 1 end}
    vlc.dialog = function()
        return {add_label=function() return widget end, add_dropdown=function() return widget end,
                add_button=function(_, label, fn)
                    buttons[label]=fn
                    if label=="Browse..." then choose=fn end
                end,
                add_text_input=function(_, value, x, y)
                    if y==5 then return {set_text=function(_, path) chosen=path end,
                                         get_text=function() return chosen or value end} end
                    if y==3 then
                        target = value
                        return {get_text=function() return target end}
                    end
                    if y==2 or y==8 then
                        offset=value
                        return {set_text=function(_, v) offset=v end, get_text=function() return offset end}
                    end
                    return widget
                end,
                show=function() end, update=function() end, delete=function() end}
    end
    local seeking = case == "seek-matched"
    if seeking then vlc.var.set(vlc.object.input(), "spu-delay", 1000000) end
    activate()
    if seeking then assert(offset=="1000", "Initial subtitle delay lost") end
    assert(choices > 0)
    if added then
        choose()
        assert(chosen == os.getenv("SUBCAST_TEST_PATH"), "Browse did not set the subtitle field")
    end
    if not seeking then deactivate() end
    io.popen, vlc.io.open = original_popen, original_open
    local path = case == "manual" and os.getenv("SUBCAST_TEST_PATH") or ""
    if case:match("matched$") then path = assert(matching_srt():match(".+")) end
    if added then
        local invalid, warning = subcast_item("127.0.0.1", port, "")
        assert(not invalid and warning:match("Browse"), "External subtitle treated as embedded")
        path = chosen
    end
    local item, err
    if not seeking then
        item, err = subcast_item("127.0.0.1", port or 8009, path)
        assert(item, err)
        if installed and path ~= "" then
            assert(item.path:match("^http://127%.0%.0%.1:%d+/%x+/movie%.m3u8$"))
        end
    end
    if port then
        if not seeking then assert(vlc.playlist.add({item}) == 1) end
        if seeking then
            local add = vlc.playlist.add
            vlc.playlist.add = function(items)
                assert(items[1].options[1]:find("ip=127.0.0.1,port=" .. port .. ",", 1, true))
                return add(items)
            end
            buttons.Cast()
            assert(menu()[1]=="Timing and jump")
            for n=1,3 do
                local marker = case .. n .. ".ready"
                for retry=1,200 do
                    vlc.misc.mwait(vlc.misc.mdate()+50000)
                    local f = io.open(marker, "r")
                    if f then f:close() break end
                    assert(retry<200,"Receiver stalled at stage " .. n)
                end
                local input = vlc.object.input()
                vlc.msg.info("SUBCAST seek " .. n .. " length " .. vlc.var.get(input,"length") ..
                    " time " .. vlc.var.get(input,"time") .. " position " .. vlc.var.get(input,"position") ..
                    " can-seek " .. tostring(vlc.var.get(input,"can-seek")))
                assert(vlc.var.get(input,"can-seek") and vlc.var.get(input,"length")>150000000)
                if n==1 then
                    input_changed()
                    playing_changed(2)
                    assert(vlc.var.get(input,"spu-delay")==1000000)
                    local function press(key, expected)
                        vlc.var.set(vlc.object.libvlc(), "key-pressed", string.byte(key))
                        vlc.misc.mwait(vlc.misc.mdate()+50000)
                        vlc.msg.info("SUBCAST hotkey " .. key .. " track " .. vlc.var.get(input,"spu-es") ..
                            " delay " .. vlc.var.get(input,"spu-delay"))
                        assert(vlc.var.get(input,"spu-delay")==expected)
                    end
                    press("g",950000)
                    press("h",1000000)
                    vlc.var.set(input, "position", 0.405)
                elseif n==2 then
                    trigger_menu(1)
                    assert(offset=="1000" and buttons.Apply)
                    buttons.Close()
                    -- Forward a segment metadata event in place of Qt. No
                    -- pause, seek or reload between the two captions.
                    vlc.var.set(input, "spu-delay", -950000)
                    -- Let VLC process the queued Track Synchronization change
                    -- before adjusting it again through its hotkey handler.
                    vlc.misc.mwait(vlc.misc.mdate()+250000)
                    assert(vlc.var.get(input,"spu-delay")==-950000)
                    vlc.var.set(vlc.object.libvlc(), "key-pressed", string.byte("g"))
                    for retry=1,40 do
                        vlc.misc.mwait(vlc.misc.mdate()+25000)
                        if vlc.var.get(input,"spu-delay")==-1000000 then break end
                    end
                    local applied=vlc.var.get(input,"spu-delay")
                    assert(applied==-1000000,"Native G delay was " .. applied)
                    meta_changed()
                    vlc.misc.mwait(vlc.misc.mdate()+15600000)
                    assert(vlc.var.get(input,"state")==2)
                    vlc.var.set(input, "position", 0.105)
                else
                    trigger_menu(1)
                    assert(offset=="-1000")
                    buttons.Reset()
                    for j=1,11 do buttons["Earlier -100"]() end
                    buttons["Later +100"]()
                    assert(offset=="-1000")
                    target = "0:01:05"
                    buttons.Jump()
                    deactivate()
                end
            end
        end
        return
    end
    assert(item.options[1]:match("chromecast{ip=127%.0%.0%.1,port=8009,http%-port=18010}$"))
    assert(item.options[2] == "demux-filter=cc_demux")
    item.options[1] = item.options[1]:gsub("chromecast{.*}$", "std{access=file,mux=ts,dst=lua-" .. case .. ".ts}")
    table.remove(item.options, 2)
    assert(vlc.playlist.add({item}) == 1)
    vlc.msg.info("SUBCAST TEST queued " .. case)
end
local ok, err = pcall(test)
if not ok then
    vlc.msg.err("SUBCAST TEST failed " .. tostring(err))
    vlc.misc.quit()
end
