#!/bin/sh
# site-net-guard.sh — keeps the tunnel on every site network (label front.site), sites#503.
# `docker network connect` (site-net.sh) is lost when compose re-creates the tunnel. Until the tunnel's
# compose file lists the edge networks itself (G1, George), this puts it back, never as its default route.
# Run every 30 s by systemd/site-net-guard.timer. Quiet when nothing is missing; logs to the journal otherwise.
T=${TUNNEL_CONTAINER:-ealida-tunnel-1}
docker inspect "$T" >/dev/null 2>&1 || exit 0
have=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$T")
for n in $(docker network ls --filter label=front.site --format '{{.Name}}'); do
  case " $have " in *" $n "*) continue ;; esac
  if docker network connect --gw-priority -1 "$n" "$T"; then
    echo "site-net-guard: $T was not on $n: reconnected"
  else
    echo "site-net-guard: $T is not on $n and reconnect failed" >&2; rc=1
  fi
done
exit ${rc:-0}
