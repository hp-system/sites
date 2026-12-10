#!/bin/sh
# site-egress.sh — outbound filter for the site containers on rw-front-web (REQ-008 D4, REQ-009 §7 S5).
# Run as root by Sergei or George; at boot and after every Docker restart by systemd/site-egress.service.
#
#   site-egress.sh status     # mode, hooked subnets, counters; changes nothing
#   site-egress.sh apply      # (re)builds the filter from the config file; idempotent
#   site-egress.sh off        # unhooks every site subnet: the sites go out as before (rollback)
#   site-egress.sh report [d] # what the sites tried to reach outside the allow list, last d days (default 7)
#
# Config: SITE_EGRESS_CONF (default /etc/site-egress.conf), lines:
#   mode log|enforce          # log: everything passes, the rest is written to the kernel log; enforce: rejected
#   site <key> <subnet>       # every subnet a site container has an address in (edge_<key> and its mirror net)
#   allow dns                 # udp/tcp 53 to the host's upstream resolvers (Docker's resolver asks from the
#                             #   container's own network namespace, so its queries pass this filter)
#   allow <cidr> [tcp|udp <port>]
# How: one chain SITE-EGRESS; DOCKER-USER jumps to it for packets *from* a site subnet. Answers to
# connections already open pass; allowed destinations pass; then LOG (20/min) and, in enforce, REJECT.
# Traffic inside one site subnet always passes (it reaches FORWARD only where br_netfilter is loaded).
set -eu
CONF=${SITE_EGRESS_CONF:-/etc/site-egress.conf}
C=SITE-EGRESS; TAG=site-egress
die() { echo "site-egress: $*" >&2; exit 1; }
ipt() { iptables -w 10 "$@"; }

hooks() { ipt -S DOCKER-USER | grep -- "-j $C" || true; }

case "${1:-}" in
status)
  ipt -S "$C" >/dev/null 2>&1 || { echo "chain $C: missing (never applied)"; exit 0; }
  echo "mode: $(ipt -S "$C" | sed -n 's/.*--comment "\{0,1\}'"$TAG"' mode \([a-z]*\).*/\1/p' | head -1)"
  echo "hooks in DOCKER-USER:"; hooks | sed 's/^/  /'
  echo "rules:"; ipt -L "$C" -n -v --line-numbers | sed 's/^/  /'
  ;;
report)
  d=${2:-7}
  journalctl -k --since "-${d}d" -o cat 2>/dev/null | grep "$TAG\[" \
    | sed -n 's/.*\(site-egress\[[a-z]*\]\).* SRC=\([^ ]*\) DST=\([^ ]*\) .*PROTO=\([A-Z]*\).* DPT=\([0-9]*\).*/\1 \2 -> \3 \4\/\5/p' \
    | sort | uniq -c | sort -rn
  ;;
off)
  hooks | sed 's/^-A /-D /' | while read -r r; do eval "ipt $r"; done
  echo "Unhooked: the sites go out without a filter. The chain $C stays (apply hooks it back)."
  ;;
apply)
  [ -r "$CONF" ] || die "config $CONF not found"
  MODE=$(awk '$1=="mode"{print $2}' "$CONF" | tail -1)
  [ "$MODE" = log ] || [ "$MODE" = enforce ] || die "mode must be log or enforce"
  SUBS=$(awk '$1=="site"{print $3}' "$CONF" | sort -u)
  [ -n "$SUBS" ] || die "no 'site <key> <subnet>' line"
  for s in $SUBS; do echo "$s" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$' || die "bad subnet $s"; done
  ipt -S DOCKER-USER >/dev/null 2>&1 || die "chain DOCKER-USER missing: is Docker running?"
  ipt -N "$C" 2>/dev/null || true
  ipt -F "$C"
  ipt -A "$C" -m conntrack --ctstate ESTABLISHED,RELATED -m comment --comment "$TAG mode $MODE" -j RETURN
  # inside the site's own subnet (site <-> tunnel, site <-> mirror) always passes, also where br_netfilter is loaded
  for s in $SUBS; do ipt -A "$C" -s "$s" -d "$s" -j RETURN; done
  awk '$1=="allow"{$1=""; print}' "$CONF" | while read -r dst proto port; do
    if [ "$dst" = dns ]; then
      R=/run/systemd/resolve/resolv.conf; [ -r "$R" ] || R=/etc/resolv.conf
      ns=$(awk '$1=="nameserver" && $2 ~ /^[0-9.]+$/ && $2 !~ /^127\./ {print $2}' "$R")
      [ -n "$ns" ] || die "allow dns: no IPv4 upstream resolver in $R"
      for n in $ns; do for p in udp tcp; do ipt -A "$C" -d "$n" -p $p --dport 53 -j RETURN; done; done
    elif [ -n "${proto:-}" ]; then
      ipt -A "$C" -d "$dst" -p "$proto" --dport "$port" -j RETURN
    else
      ipt -A "$C" -d "$dst" -j RETURN
    fi
  done
  ipt -A "$C" -m limit --limit 20/min --limit-burst 20 -j LOG --log-prefix "$TAG[$MODE] "
  if [ "$MODE" = enforce ]; then
    ipt -A "$C" -p tcp -j REJECT --reject-with tcp-reset
    ipt -A "$C" -j REJECT --reject-with icmp-admin-prohibited
  else
    ipt -A "$C" -j RETURN
  fi
  # hooks: exactly one per configured subnet, at the top of DOCKER-USER; stale ones removed
  hooks | while read -r r; do
    s=$(echo "$r" | sed -n 's/.*-s \([^ ]*\) .*/\1/p')
    echo "$SUBS" | grep -qx "$s" || eval "ipt $(echo "$r" | sed 's/^-A /-D /')"
  done
  for s in $SUBS; do
    ipt -C DOCKER-USER -s "$s" -m comment --comment "$TAG" -j "$C" 2>/dev/null \
      || ipt -I DOCKER-USER 1 -s "$s" -m comment --comment "$TAG" -j "$C"
  done
  echo "Applied: mode $MODE, subnets $(echo $SUBS)."
  ;;
*) die "usage: site-egress.sh status|apply|off|report [days]" ;;
esac
