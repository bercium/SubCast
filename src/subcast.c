/* SubCast for VLC 3.0.24 (Win64). */
#define MODULE_STRING "subcast"
#define __PLUGIN__
#include <winsock2.h>
#include <ws2tcpip.h>
#include <vlc_common.h>
#include <vlc_plugin.h>
#include <vlc_renderer_discovery.h>
#include <vlc_sout.h>

static int discover(vlc_object_t *);
static void stop_discovery(vlc_object_t *);
static int open_output(vlc_object_t *);
static void close_output(vlc_object_t *);

VLC_RD_PROBE_HELPER("subcast_renderer", "SubCast - Chromecast with subtitles")

vlc_module_begin()
    set_description("SubCast - Chromecast with subtitles")
    set_category(CAT_SOUT)
    set_subcategory(SUBCAT_SOUT_RENDERER)
    set_capability("renderer_discovery", 0)
    add_shortcut("subcast_renderer")
    set_callbacks(discover, stop_discovery)
    VLC_RD_PROBE_SUBMODULE
    add_submodule()
        set_description("SubCast subtitle burn-in")
        set_capability("sout stream", 0)
        add_shortcut("subcast")
        set_callbacks(open_output, close_output)
vlc_module_end()

/* Never interpolate a discovered device name or arbitrary options into
 * the output chain. Only the numeric address and port cross this boundary. */
static bool valid_host(const char *host)
{
    struct in6_addr addr;
    return host && (inet_pton(AF_INET, host, &addr) == 1 ||
                    inet_pton(AF_INET6, host, &addr) == 1);
}

static bool valid_port(const char *port)
{
    return port && *port && strlen(port) <= 5 &&
           strspn(port, "0123456789") == strlen(port) &&
           atoi(port) > 0 && atoi(port) <= 65535;
}

struct entry {
    vlc_renderer_item_t *source, *item;
    struct entry *next;
};

struct vlc_renderer_discovery_sys {
    vlc_renderer_discovery_t *mdns;
    struct entry *items;
};

static void found(vlc_renderer_discovery_t *child, vlc_renderer_item_t *source)
{
    vlc_renderer_discovery_t *rd = child->owner.sys;
    int flags = vlc_renderer_item_flags(source);
    if (!(flags & VLC_RENDERER_CAN_VIDEO) ||
        strcmp(vlc_renderer_item_type(source), "chromecast"))
        return;

    /* VLC 3 exposes the endpoint only through the renderer's sout string. */
    char host[46], port[6], delimiter;
    if (sscanf(vlc_renderer_item_sout(source),
               "chromecast{ip=%45[0-9a-fA-F.:],port=%5[0-9]%c",
               host, port, &delimiter) != 3 || delimiter != ',' ||
        !valid_host(host) || !valid_port(port))
        return;

    char uri[80];
    snprintf(uri, sizeof(uri), strchr(host, ':') ? "subcast://[%s]:%s" :
                                                  "subcast://%s:%s", host, port);
    const char *name = vlc_renderer_item_name(source);
    const char suffix[] = " (with subtitles)";
    char *label = malloc(strlen(name) + sizeof(suffix));
    if (!label)
        return;
    strcpy(label, name);
    strcat(label, suffix);
    vlc_renderer_item_t *item = vlc_renderer_item_new("chromecast", label, uri,
        NULL, "cc_demux", vlc_renderer_item_icon_uri(source), flags);
    free(label);
    if (!item)
        return;
    struct entry *e = malloc(sizeof(*e));
    if (!e) {
        vlc_renderer_item_release(item);
        return;
    }
    *e = (struct entry){source, item, rd->p_sys->items};
    rd->p_sys->items = e;
    vlc_rd_add_item(rd, item);
}

static void lost(vlc_renderer_discovery_t *child, vlc_renderer_item_t *source)
{
    vlc_renderer_discovery_t *rd = child->owner.sys;
    struct entry **link = &rd->p_sys->items;
    while (*link && (*link)->source != source)
        link = &(*link)->next;
    if (*link) {
        struct entry *e = *link;
        *link = e->next;
        vlc_rd_remove_item(rd, e->item);
        vlc_renderer_item_release(e->item);
        free(e);
    }
}

static int discover(vlc_object_t *obj)
{
    vlc_renderer_discovery_t *rd = (vlc_renderer_discovery_t *)obj;
    rd->p_sys = calloc(1, sizeof(*rd->p_sys));
    if (!rd->p_sys)
        return VLC_ENOMEM;
    const struct vlc_renderer_discovery_owner owner = {rd, found, lost};
    rd->p_sys->mdns = vlc_rd_new(obj, "microdns_renderer", &owner);
    if (!rd->p_sys->mdns) {
        free(rd->p_sys);
        return VLC_EGENERIC;
    }
    return VLC_SUCCESS;
}

static void stop_discovery(vlc_object_t *obj)
{
    vlc_renderer_discovery_t *rd = (vlc_renderer_discovery_t *)obj;
    /* microdns joins its callback thread before we free the list. */
    vlc_rd_release(rd->p_sys->mdns);
    while (rd->p_sys->items) {
        struct entry *e = rd->p_sys->items;
        rd->p_sys->items = e->next;
        vlc_renderer_item_release(e->item);
        free(e);
    }
    free(rd->p_sys);
}

struct sout_stream_sys_t {
    sout_stream_t *first, *last;
};

static sout_stream_id_sys_t *add_track(sout_stream_t *s, const es_format_t *fmt)
{
    if (fmt->i_cat == SPU_ES)
        msg_Dbg(s, "SubCast received a subtitle track");
    return sout_StreamIdAdd(s->p_sys->first, fmt);
}

static void del_track(sout_stream_t *s, sout_stream_id_sys_t *id)
{
    sout_StreamIdDel(s->p_sys->first, id);
}

static int send_block(sout_stream_t *s, sout_stream_id_sys_t *id, block_t *block)
{
    return sout_StreamIdSend(s->p_sys->first, id, block);
}

static void flush_track(sout_stream_t *s, sout_stream_id_sys_t *id)
{
    sout_StreamFlush(s->p_sys->first, id);
}

#define TRANSCODE "transcode{vcodec=h264,venc=x264{preset=veryfast," \
                  "tune=zerolatency,profile=main,keyint=60},vb=6000,soverlay}"

static int open_output(vlc_object_t *obj)
{
    sout_stream_t *s = (sout_stream_t *)obj;
    char chain[320] = TRANSCODE;
    /* An explicit downstream module lets the same overlay run to a local
     * file for verification. A renderer item is always a terminal module. */
    if (!s->p_next) {
        const char *host = NULL, *port = NULL;
        for (config_chain_t *c = s->p_cfg; c; c = c->p_next) {
            if (!strcmp(c->psz_name, "ip")) host = c->psz_value;
            if (!strcmp(c->psz_name, "port")) port = c->psz_value;
        }
        if (!valid_host(host) || !valid_port(port)) {
            msg_Err(s, "Expected a numeric Chromecast address and port");
            return VLC_EGENERIC;
        }
        snprintf(chain, sizeof(chain), TRANSCODE ":chromecast{ip=%s,port=%s}",
                 host, port);
    }

    sout_stream_sys_t *sys = calloc(1, sizeof(*sys));
    if (!sys)
        return VLC_ENOMEM;
    sys->first = sout_StreamChainNew(s->p_sout, chain, s->p_next, &sys->last);
    if (!sys->first) {
        free(sys);
        return VLC_EGENERIC;
    }
    s->p_sys = sys;
    s->pf_add = add_track;
    s->pf_del = del_track;
    s->pf_send = send_block;
    s->pf_flush = flush_track;
    return VLC_SUCCESS;
}

static void close_output(vlc_object_t *obj)
{
    sout_stream_t *s = (sout_stream_t *)obj;
    sout_StreamChainDelete(s->p_sys->first, s->p_sys->last);
    free(s->p_sys);
}
