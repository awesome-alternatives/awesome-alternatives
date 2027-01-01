# Web servers and reverse proxies

Serve sites, terminate TLS and route traffic to services.

| Tool | Language | Licence | Latest | Stars | Replaces |
|---|---|---|---|---:|---|
| [frp](https://github.com/fatedier/frp) | Go | Apache-2.0 | [v0.73.0](https://github.com/fatedier/frp/releases/tag/v0.73.0) | 111384 | ngrok (partial), Cloudflare Tunnel (partial) |
| [Caddy](https://github.com/caddyserver/caddy) | Go | Apache-2.0 | [v2.11.9](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) signed | 80676 | nginx (full) |
| [Traefik](https://github.com/traefik/traefik) | Go | MIT | [v3.8.3](https://github.com/traefik/traefik/releases/tag/v3.8.3) signed | 66295 | nginx (partial), ingress-nginx (full) |
| [Nginx Proxy Manager](https://github.com/NginxProxyManager/nginx-proxy-manager) | JavaScript | MIT | [v2.17.1](https://github.com/NginxProxyManager/nginx-proxy-manager/releases/tag/v2.17.1) signed | 35143 | Traefik (partial), Caddy (partial) |
| [nginx](https://github.com/nginx/nginx) | C | BSD-2-Clause | [release-1.31.11](https://github.com/nginx/nginx/releases/tag/release-1.31.11) | 34783 | HAProxy (partial) |
| [Envoy](https://github.com/envoyproxy/envoy) | C++ | Apache-2.0 | [v1.40.2](https://github.com/envoyproxy/envoy/releases/tag/v1.40.2) | 29486 | nginx (partial) |
| [Pangolin](https://github.com/fosrl/pangolin) | TypeScript | Other | [1.29.1](https://github.com/fosrl/pangolin/releases/tag/1.29.1) signed | 24490 | Cloudflare Tunnel (full), ngrok (partial) |
| [ingress-nginx](https://github.com/kubernetes/ingress-nginx) archived | Go | Apache-2.0 | [controller-v1.15.1](https://github.com/kubernetes/ingress-nginx/releases/tag/controller-v1.15.1) signed | 19408 | none |
| [rathole](https://github.com/rathole-org/rathole) | Rust | Apache-2.0 | [v0.5.0](https://github.com/rathole-org/rathole/releases/tag/v0.5.0) signed | 14620 | ngrok (partial), frp (full) |
| [OpenResty](https://github.com/openresty/openresty) | C | Other | [v1.31.11.1](https://github.com/openresty/openresty/releases/tag/v1.31.11.1) | 14288 | nginx (drop-in) |
| [Tengine](https://github.com/alibaba/tengine) | C | BSD-2-Clause | [3.2.1](https://github.com/alibaba/tengine/releases/tag/3.2.1) | 13480 | nginx (drop-in) |
| [Nginx UI](https://github.com/0xJacky/nginx-ui) | Go | AGPL-3.0 | [v3.6.1](https://github.com/0xJacky/nginx-ui/releases/tag/v3.6.1) | 12011 | Nginx Proxy Manager (partial) |
| [FrankenPHP](https://github.com/php/frankenphp) | Go | MIT | [v1.14.3](https://github.com/php/frankenphp/releases/tag/v1.14.3) | 11620 | nginx (partial) |
| [H2O](https://github.com/h2o/h2o) | C | MIT | [tag-no-more-releases](https://github.com/h2o/h2o/releases/tag/tag-no-more-releases) | 11593 | nginx (partial) |
| [BunkerWeb](https://github.com/bunkerity/bunkerweb) | Python | AGPL-3.0 | [v1.6.20](https://github.com/bunkerity/bunkerweb/releases/tag/v1.6.20) signed | 11578 | Cloudflare WAF (partial), ModSecurity (partial) |
| [HAProxy](https://github.com/haproxy/haproxy) | C | Other | [v3.5.0](https://github.com/haproxy/haproxy/releases/tag/v3.5.0) | 7090 | nginx (partial) |
| [Zoraxy](https://github.com/tobychui/zoraxy) | HTML | AGPL-3.0 | [v3.3.6-rc1](https://github.com/tobychui/zoraxy/releases/tag/v3.3.6-rc1) signed | 5638 | Nginx Proxy Manager (full) |
| [zrok](https://github.com/openziti/zrok) | Go | Apache-2.0 | [v2.0.13](https://github.com/openziti/zrok/releases/tag/v2.0.13) signed | 4881 | ngrok (full), Cloudflare Tunnel (partial) |
| [sish](https://github.com/antoniomika/sish) | Go | MIT | [v4.2.1](https://github.com/antoniomika/sish/releases/tag/v4.2.1) | 4836 | ngrok (full) |
| [Keepalived](https://github.com/acassen/keepalived) | C | GPL-2.0 | [v2.4.3](https://github.com/acassen/keepalived/releases/tag/v2.4.3) | 4775 | none |
| [Emissary-ingress](https://github.com/emissary-ingress/emissary) | Python | Apache-2.0 | [v4.2.0](https://github.com/emissary-ingress/emissary/releases/tag/v4.2.0) signed | 4530 | ingress-nginx (full), Kong Gateway (partial) |
| [Octelium](https://github.com/octelium/octelium) | Go | AGPL-3.0 | [v0.55.0](https://github.com/octelium/octelium/releases/tag/v0.55.0) | 4313 | Cloudflare Tunnel (partial) |
| [Apache HTTP Server](https://github.com/apache/httpd) | C | Apache-2.0 | [2.4.72](https://github.com/apache/httpd/releases/tag/2.4.72) | 4056 | none |
| [Contour](https://github.com/projectcontour/contour) | HTML | Apache-2.0 | [v1.34.0](https://github.com/projectcontour/contour/releases/tag/v1.34.0) | 3976 | ingress-nginx (full) |
| [Sōzu](https://github.com/sozu-proxy/sozu) | Rust | AGPL-3.0 | [2.3.8](https://github.com/sozu-proxy/sozu/releases/tag/2.3.8) | 3787 | HAProxy (partial) |
| [Envoy Gateway](https://github.com/envoyproxy/gateway) | Go | Apache-2.0 | [v1.10.1](https://github.com/envoyproxy/gateway/releases/tag/v1.10.1) | 3243 | ingress-nginx (full) |
| [Squid](https://github.com/squid-cache/squid) | C++ | GPL-2.0 | [SQUID_7_8](https://github.com/squid-cache/squid/releases/tag/SQUID_7_8) | 3208 | Apache Traffic Server (partial) |
| [Angie](https://github.com/webserver-llc/angie) | C | BSD-2-Clause | [Angie-1.12.8](https://github.com/webserver-llc/angie/releases/tag/Angie-1.12.8) | 2656 | nginx (drop-in) |
| [Static Web Server](https://github.com/static-web-server/static-web-server) | Rust | Apache-2.0 | [v2.44.4](https://github.com/static-web-server/static-web-server/releases/tag/v2.44.4) signed | 2477 | nginx (partial) |
| [Apache Traffic Server](https://github.com/apache/trafficserver) | C++ | Apache-2.0 | [10.2.2](https://github.com/apache/trafficserver/releases/tag/10.2.2) | 2008 | nginx (partial) |
| [OpenLiteSpeed](https://github.com/litespeedtech/openlitespeed) | C++ | GPL-3.0 | [v1.9.6](https://github.com/litespeedtech/openlitespeed/releases/tag/v1.9.6) | 1500 | nginx (partial) |

[All categories](../README.md#catalog)
