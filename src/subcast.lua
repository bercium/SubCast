-- VLC 3 Lua extension. Only adds a cast playlist item on an explicit click.
function descriptor()
    return {
        title = "SubCast - Cast with subtitles",
        version = "1.6",
        author = "SubCast",
        shortdesc = "SubCast - Cast with subtitles",
        description = "Burn the selected subtitles into a Chromecast stream.",
        capabilities = {"input-listener", "playing-listener", "meta-listener", "menu"}
    }
end

local transcode = "transcode{vcodec=h264,venc=x264{preset=veryfast,tune=zerolatency,profile=main,keyint=60},vb=6000,soverlay}"
local dialog, selector, manual, external, status, delay_field
local devices = {}
local session, displayed_delay
-- VLC scans descriptors without the standard Lua libraries. Only look up
-- the launcher environment after the extension has been activated.
local function portable_base()
    return os.getenv("SUBCAST_BASE")
end

-- Only fixed helper commands enter the shell. Pass media paths as data.
local commands = {
    discover = [[""%ProgramFiles%\nodejs\node.exe" "%LOCALAPPDATA%\SubCast\src\discover.cjs" --list"]],
    serve = [[""%ProgramFiles%\nodejs\node.exe" "%LOCALAPPDATA%\SubCast\src\launch.cjs" --serve"]],
    pick = [[""%ProgramFiles%\nodejs\node.exe" "%LOCALAPPDATA%\SubCast\src\launch.cjs" --pick"]],
    pick_portable = [[""%ProgramFiles%\nodejs\node.exe" "%SUBCAST_PICKER%" --pick"]]
}

local function windows()
    return package.config:sub(1, 1) == "\\"
end

local function local_path(path)
    if not path then return false end
    if windows() then return path:match("^%a:[/\\]") ~= nil end
    return path:sub(1, 1) == "/"
end

local function helper_command(action)
    if windows() then return commands[action] end
    local function quote(value)
        return "'" .. value:gsub("'", "'\\''") .. "'"
    end
    local root = vlc.config.userdatadir() .. "/subcast"
    local script = action == "discover" and "discover.cjs" or "launch.cjs"
    local flags = {discover="--list", serve="--serve", pick="--pick"}
    return "/bin/sh " .. quote(root .. "/tools/run") .. " " ..
        quote(root .. "/src/" .. script) .. " " .. flags[action]
end

local function helper(action)
    local ok, output = pcall(function()
        local p = assert(io.popen(helper_command(action), "r"))
        local data = ""
        if action == "pick" or action == "pick_portable" then
            for line in p:lines() do
                if vlc.keep_alive then vlc.keep_alive() end
                if line ~= "" then data = line end
            end
        else
            data = p:read("*a")
        end
        p:close()
        return data
    end)
    if ok then return output end
    return (action == "pick" or action == "pick_portable") and "ERROR" or ""
end

local function valid_ip(ip)
    if not ip:match("^%d+%.%d+%.%d+%.%d+$") then return false end
    for part in ip:gmatch("%d+") do
        if #part > 3 or tonumber(part) > 255 or tostring(tonumber(part)) ~= part then
            return false
        end
    end
    return true
end

local function trim(text)
    return (text:gsub("^%s+", ""):gsub("%s+$", ""))
end

local function load_devices()
    selector:clear()
    devices = {}
    local text = ""
    if portable_base() then
        local file = vlc.io.open(vlc.config.userdatadir() .. "/subcast-tvs.tsv", "rb")
        if file then
            text = file:read("*a") or ""
            file:close()
        end
    else
        status:set_text("Looking for TVs on this network...")
        dialog:update()
        text = helper("discover")
    end
    for line in text:gmatch("[^\r\n]+") do
        local ip, port, name = line:match("^([%d.]+)\t(%d+)\t(.+)$")
        if ip and valid_ip(ip) and tonumber(port) > 0 and tonumber(port) <= 65535 then
            table.insert(devices, {ip, tonumber(port)})
            selector:add_value(name .. " (" .. ip .. ")", #devices)
        end
    end
    if #devices == 0 then
        selector:add_value("No TVs found", 0)
        status:set_text("Try Scan again or enter your TV's IPv4 address.")
    else
        status:set_text("For a separate SRT, check the file above or click Browse.")
    end
end

local function request_helper(query)
    local endpoint = portable_base() or helper("serve")
    local origin = endpoint:match("^(http://127%.0%.0%.1:%d+)/%x+$")
    if not origin and not portable_base() then return nil end
    local response = vlc.stream(endpoint .. query)
    return response and response:read(100), origin
end

local function playback_url(query)
    local path, origin = request_helper(query)
    if not origin then return nil, "SubCast helper unavailable. Reinstall SubCast and restart VLC." end
    if not path or not (path:match("^/%x+/movie%.ts$") or path:match("^/%x+/movie%.m3u8$")) then
        return nil, "Cannot prepare this video. Check both file paths and formats."
    end
    return origin .. path
end

local function readable(path)
    if not local_path(path) then return false end
    local f = vlc.io.open(path, "rb")
    if not f then return false end
    f:close()
    return true
end

-- VLC's Add Subtitle File does not expose the path to Lua. Qt saves its last
-- file dialog URL at exit. Only suggest an existing SRT with a matching title.
local function previous_srt(video)
    local ini = vlc.io.open(vlc.config.configdir() .. "/vlc-qt-interface.ini", "rb")
    if not ini then return "" end
    local url
    while true do
        local line = ini:read("*l")
        if not line then break end
        if line:match("^filedialog%-path=") then
            url = line:match("(file:///.-%.[sS][rR][tT])%)%s*$")
            break
        end
    end
    ini:close()
    if not url then return "" end
    local path = vlc.strings.make_path(url)
    if not path then return "" end
    local function title(p)
        local stem = p:match("([^/\\]+)%.[^.]+$") or ""
        return stem:lower():gsub("[^%w]+", " "):gsub(" +$", "")
    end
    local movie = title(video)
    local sub = title(path)
    for n = 1, 3 do
        if #sub < 10 then break end
        if (movie .. " "):sub(1, #sub + 1) == sub .. " " then
            return readable(path) and path or ""
        end
        -- Allow language tags such as .eng-en.srt.
        sub = sub:match("^(.*) %a%a%a?$")
        if not sub then break end
    end
    return ""
end

function matching_srt()
    local item = vlc.input.item()
    if not item or not item:uri():match("^file://") then return "" end
    local file = vlc.strings.make_path(item:uri())
    if not file then return "" end
    local path = file:gsub("%.[^./\\]+$", ".srt")
    if path == file then return "" end
    if readable(path) then return path end
    return previous_srt(file)
end

local function track_index(input, name, selected)
    local ids = vlc.var.get_list(input, name)
    local index = 0
    if type(ids) == "table" then
        for _, id in ipairs(ids) do
            if id == selected then return index end
            if id >= 0 then index = index + 1 end
        end
    end
    return 0
end

local function input_delay(input)
    return input and math.floor((vlc.var.get(input, "spu-delay") or 0) / 1000 + 0.5) or 0
end

function subcast_item(ip, port, path, delay)
    if not valid_ip(ip) or not port or port < 1 or port > 65535 then
        return nil, "Enter a valid TV IPv4 address."
    end
    local input, item = vlc.object.input(), vlc.input.item()
    if not input or not item then return nil, "Open a video first." end
    if not item:uri():match("^file://") then return nil, "Open a local video file." end
    local cast_output = "chromecast{ip=" .. ip .. ",port=" .. port .. ",http-port=18010}"
    local options = {
        "sout=#" .. transcode .. ":" .. cast_output,
        "demux-filter=cc_demux", "sout-spu", "no-sout-keep", "no-sub-autodetect-file"
    }
    local sub = vlc.var.get(input, "spu-es")
    local audio = vlc.var.get(input, "audio-es")
    local time = math.floor((vlc.var.get(input, "time") or 0) / 1000000)
    if time < 2 then time = 0 end
    local uri = item:uri()
    delay = delay or input_delay(input)
    if path ~= "" then
        local video = vlc.strings.make_path(uri)
        if not local_path(video) then return nil, "Choose a video on a local drive." end
        if not local_path(path) then return nil, "Enter a full local subtitle file path." end
        local ext = path:lower():match("%.([%w]+)$")
        if not ({srt=true,ass=true,ssa=true,vtt=true})[ext] then return nil, "Use SRT, ASS, SSA or VTT." end
        if not readable(path) then return nil, "Cannot read the subtitle file." end
        local index = track_index(input, "audio-es", audio)
        local length = math.max(0, math.floor((vlc.var.get(input, "length") or 0) / 1000))
        if length > 99999999 then length = 0 end
        local encode = vlc.strings.encode_uri_component
        local err
        uri, err = playback_url("?video=" .. encode(video) ..
              "&sub=" .. encode(path) .. "&audio=" .. index .. "&start=" .. time ..
              "&length=" .. length .. "&delay=" .. delay)
        if not uri then return nil, err end
        if length > 0 then
            -- VLC's native delay shortcuts require a selected SPU. This
            -- track's only cue lies past the end of every supported playlist.
            local timing
            if windows() then
                local folder = portable_base() and os.getenv("SUBCAST_PICKER"):match("^(.*)[/\\]")
                    or (os.getenv("LOCALAPPDATA") .. "\\SubCast\\src")
                timing = folder .. "\\timing.srt"
            else
                timing = vlc.config.userdatadir() .. "/subcast/src/timing.srt"
            end
            table.insert(options, "sub-file=" .. timing)
        end
        if length > 0 and time > 0 then table.insert(options, "start-time=" .. time) end
        -- FFmpeg already burned in this track, so VLC only has to cast it.
        options[1] = "sout=#" .. cast_output
    elseif sub and sub >= 0 then
        local video = vlc.strings.make_path(uri)
        local count = video and request_helper("?inspect=1&video=" .. vlc.strings.encode_uri_component(video))
        local index = track_index(input, "spu-es", sub)
        if tonumber(count) and index >= tonumber(count) then
            return nil, "VLC added this track separately. Click Browse and select the SRT."
        end
        table.insert(options, "sub-track-id=" .. sub)
        if audio and audio >= 0 then table.insert(options, "audio-track-id=" .. audio) end
        if time > 0 then table.insert(options, "start-time=" .. time) end
    else
        return nil, "Click Browse for a subtitle file or select an embedded track in VLC."
    end
    return {path = uri, name = "SubCast - " .. item:name(), options = options}
end

local function browse()
    local path = helper(portable_base() and "pick_portable" or "pick")
    if path == "ERROR" then
        status:set_text("Could not open the picker. Paste the full subtitle path instead.")
    elseif path ~= "" then
        external:set_text(path)
        status:set_text("The selected subtitle file will be burned into the video.")
    end
end

local function read_delay()
    local value = trim(delay_field:get_text())
    if not value:match("^[+-]?%d+$") or math.abs(tonumber(value)) > 3600000 then
        status:set_text("Enter a delay in milliseconds, between -3600000 and 3600000.")
        return nil
    end
    return tonumber(value)
end

local function delay_controls(row, initial)
    displayed_delay = initial
    local function step(delta)
        local value = read_delay()
        if value then delay_field:set_text(tostring(value + delta)) end
    end
    dialog:add_label("Subtitle delay (ms) for a separate file", 1, row, 3, 1)
    dialog:add_button("Earlier -100", function() step(-100) end, 1, row + 1)
    delay_field = dialog:add_text_input(tostring(initial), 2, row + 1)
    dialog:add_button("Later +100", function() step(100) end, 3, row + 1)
end

local function session_base(uri)
    return uri and uri:match("^(http://127%.0%.0%.1:%d+/%x+/)movie%.m3u8$")
end

local function sync(base, query)
    local response = vlc.stream(base .. "delay" .. query)
    if not response then return end
    local value, anchor = (response:read(32) or ""):match("^(-?%d+),(%d+)$")
    return tonumber(value), tonumber(anchor)
end

local function elapsed(input)
    return input and math.max(0, vlc.var.get(input, "time") or 0) or 0
end

local function update_stream(input, base, value, position)
    local length = vlc.var.get(input, "length") or 0
    if length <= 0 then return false end
    local applied = sync(base, "?ms=" .. value)
    if applied ~= value then return false end
    if session then session.applied = value end
    if input_delay(input) ~= value then vlc.var.set(input, "spu-delay", value * 1000) end
    -- Only Jump changes playback position. Already encoded frames stay intact.
    if position then vlc.var.set(input, "time", math.min(position, length - 1)) end
    return true
end

-- VLC 3 has no direct spu-delay callback. Its HLS demuxer publishes program
-- metadata for each new service table. Sample the delay at those boundaries.
local function follow_cast(playing)
    if not session then return end
    local item, input = vlc.input.item(), vlc.object.input()
    if not item or not input or item:uri() ~= session.uri then
        if session.attached then vlc.deactivate() end
        return
    end
    if not session.attached then
        session.attached = true
        vlc.var.set(input, "spu-delay", session.applied * 1000)
        -- VLC 3 forwards the restored art field as an item metadata event.
        -- Declare no artwork on the transient Cast item only.
        if not item:metas().artwork_url then item:set_meta("artwork_url", "") end
    elseif playing then
        local native = input_delay(input)
        if native ~= session.applied and update_stream(input, session.base, native) then
            if delay_field then
                displayed_delay = native
                delay_field:set_text(tostring(native))
            end
        end
    end
end

function input_changed()
    follow_cast(false)
end

function playing_changed(state)
    if state == 2 then follow_cast(true) end
end

function meta_changed()
    if session and session.attached then follow_cast(true) end
end

local function timing_dialog(uri, base)
    local initial, start = sync(base, "")
    if not initial then
        dialog:add_label("This session has ended. Reopen the movie to cast again.", 1, 1)
        dialog:add_button("Close", close, 1, 2)
        dialog:show()
        return
    end
    if not session then session = {uri=uri, base=base, applied=initial, attached=true} end
    delay_controls(1, input_delay(vlc.object.input()))
    local function session_input()
        local input, item = vlc.object.input(), vlc.input.item()
        if input and item and item:uri() == uri then return input end
        status:set_text("The movie changed. Reopen SubCast.")
    end
    local seconds = math.floor(start / 1000 + elapsed(vlc.object.input()) / 1000000)
    dialog:add_label("Jump to (h:mm:ss)", 1, 3)
    local target = dialog:add_text_input(string.format("%d:%02d:%02d",
        math.floor(seconds/3600), math.floor(seconds/60)%60, seconds%60), 2, 3)
    status = dialog:add_label("Use VLC's subtitle delay. Buffered captions keep their timing.", 1, 4, 3, 1)
    local function update(jump)
        local input = session_input()
        if not input then return end
        local value = read_delay()
        if not value then return end
        if value == displayed_delay then value = input_delay(input) end
        local length = vlc.var.get(input, "length") or 0
        local position
        if jump then
            local text = trim(target:get_text())
            if text:match("^%d%d?:%d%d$") then text = "0:" .. text end
            local h,m,s = text:match("^(%d%d?):([0-5]%d):([0-5]%d)$")
            position = h and (h*3600 + m*60 + s) * 1000000
            if not position or position >= length then
                status:set_text("Enter a time within the movie, such as 0:42:30.")
                return
            end
        end
        if not update_stream(input, base, value, position) then
            status:set_text("Session unavailable. Reopen SubCast.")
            return
        end
        displayed_delay = value
        delay_field:set_text(tostring(value))
        status:set_text("New sections will use " .. value .. " ms.")
    end
    dialog:add_button("Jump", function() update(true) end, 3, 3)
    dialog:add_button("Close", close, 1, 5)
    dialog:add_button("Reset", function() delay_field:set_text("0") end, 2, 5)
    dialog:add_button("Apply", function() update(false) end, 3, 5)
    dialog:show()
end

local function dismiss()
    if dialog then dialog:delete() end
    dialog, delay_field, status, selector, manual, external = nil, nil, nil, nil, nil, nil
end

function menu()
    return {session and "Timing and jump" or "Cast settings"}
end

function trigger_menu(id)
    if id ~= 1 then return end
    if session and not session.attached then return end
    if dialog then dialog:show() else activate() end
end

local function cast()
    local ip, port = trim(manual:get_text()), 8009
    local tv = devices[selector:get_value()]
    if ip == "" and tv then ip, port = tv[1], tv[2] end
    local path = trim(external:get_text()):gsub('^"(.*)"$', "%1")
    local delay = read_delay()
    if not delay then return end
    if delay == displayed_delay then delay = input_delay(vlc.object.input()) end
    local next_item, reason = subcast_item(ip, port, path, delay)
    if not next_item then
        status:set_text(reason)
    else
        local base = session_base(next_item.path)
        if base then
            session = {uri=next_item.path, base=base, applied=delay}
            dismiss()
        end
        if vlc.playlist.add({next_item}) ~= 1 then
            session = nil
            if not dialog then activate() end
            status:set_text("VLC could not open this video.")
        elseif not base then vlc.deactivate() end
    end
end

function activate()
    dialog = vlc.dialog("SubCast")
    local item = vlc.input.item()
    local uri = item and item:uri()
    local base = session_base(uri)
    if base then return timing_dialog(uri, base) end
    dialog:add_label("<b>Cast with subtitles</b>", 1, 1, 3, 1)
    dialog:add_label("Keep Playback &gt; Renderer on Local or No renderer.", 1, 2, 3, 1)
    dialog:add_label("TV", 1, 3)
    selector = dialog:add_dropdown(2, 3, 1, 1)
    dialog:add_button(portable_base() and "Reload list" or "Scan again", load_devices, 3, 3)
    dialog:add_label("TV IP override", 1, 4)
    manual = dialog:add_text_input("", 2, 4, 2, 1)
    dialog:add_label("Subtitle file", 1, 5)
    external = dialog:add_text_input(matching_srt(), 2, 5, 1, 1)
    dialog:add_button("Browse...", browse, 3, 5)
    dialog:add_label("Leave the file blank only for embedded subtitles.", 1, 6, 3, 1)
    delay_controls(7, input_delay(vlc.object.input()))
    status = dialog:add_label("", 1, 9, 3, 1)
    dialog:add_button("Cancel", close, 2, 10)
    dialog:add_button("Cast", cast, 3, 10)
    dialog:show()
    load_devices()
end

function deactivate()
    session = nil
    dismiss()
end

function close()
    if session then dismiss() else vlc.deactivate() end
end
