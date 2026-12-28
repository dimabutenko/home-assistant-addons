# HA Log Agent

Reads Home Assistant logs from Loki, lets an Ollama model on your PC group them into incidents and investigate their causes with VictoriaMetrics metrics and log search, and writes the incidents as tickets (a JSON file or Vikunja). Runs once at start and then daily. No web UI.

See [DOCS.md](DOCS.md) for setup and options. The application lives in `dimabutenko/my-agents` (`HaLogAgent.Meai`); this add-on only runs its prebuilt image.
