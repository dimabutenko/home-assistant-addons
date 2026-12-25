# Alloy Logs

Grafana Alloy for the Home log pipeline: the HA host journal and the syslog that syslog-ng forwards, to Loki. The pipeline itself (labels, secret masking) lives in `*.alloy` files in the add-on's own config folder, not in the image, and can be edited from the graph page, which shows the line rates of the components and where the stages of a pipeline can also be added, removed and reordered. Sources, processors, label rules and Loki outputs can be created there, and blocks are connected and disconnected on the graph and deleted with the references to them. See `DOCS.md`.
