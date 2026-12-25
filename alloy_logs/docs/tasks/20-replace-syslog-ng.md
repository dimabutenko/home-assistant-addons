# 20 — Receive device syslog in Alloy, without the syslog-ng add-on (low priority)

**Goal:** routers and devices send syslog straight to Alloy Logs, and the syslog-ng add-on can be removed.

## Now
Devices -> UDP 5514 -> syslog-ng -> TCP 1514 (internal) -> `loki.source.syslog` -> Loki. See the smart-home repository:
`docs/log-pipeline.md`, `instances/home/logs/syslog-ng.conf`, `alloy/30-syslog.alloy`.

syslog-ng does more than forward:
- reads time stamps without a zone as UTC;
- keeps the sender's own host name for 192.168.1.1 (the VPN NAT of Hutor: tenko, the Hutor router and Kroks share it) and
  turns the home router's name back into that address;
- replaces the host name of every other sender with its IP address, which the Alloy rules match;
- makes no reverse DNS lookups.

## Scope
- Find out first, with test datagrams: how Alloy reads an RFC3164 stamp without a zone, which labels carry the sender
  address over UDP, whether the published UDP port keeps that address, and whether Alloy makes DNS lookups.
- Report whether all four points can be kept; stop if one cannot.
- If they can: publish the UDP port in `config.yaml`, rewrite the syslog rules, plan the switch with no lost lines and a way
  back.

## Constraints
The labels `site`, `device`, `source`, `service_name` and the event time stay as they are. Devices are reconfigured only if
the port cannot stay 5514. Changes on HA, the routers and devices need the user's approval.

## Verification
The same test datagrams through both paths give the same labels and time in Loki.

## Definition of Done
Either the finding why syslog-ng stays is recorded, or every sender arrives through Alloy and the user has seen it.
