#!/usr/bin/env bash
# Regenerates the seed set of ESPHome stub schemas (task 11).
#
#   docs/esphome-seed.sh <unpacked schema.zip dir> <esphome version> [schemas dir]
#
# Get the input first (developer machine, not the add-on):
#   gh release download <version> -R esphome/esphome-schema -p schema.zip
#   unzip schema.zip -d esphome-schema      # -> esphome-schema/schema/*.json
#
# Hubs come first because later specs resolve their `use_id` targets (`i2c_id`, `uart_id`, ...) against
# the components that already exist. Ported components are never overwritten (the importer refuses).
# See docs/ESPHOME_IMPORT.md for the licence rules (structure only, no ESPHome documentation text).
set -euo pipefail

FROM="${1:?usage: esphome-seed.sh <schema dir> <esphome version> [schemas dir]}"
VERSION="${2:?usage: esphome-seed.sh <schema dir> <esphome version> [schemas dir]}"
OUT="${3:-schemas}"
ENGINE="${BUILDER_ENGINE:-cargo run -q -p builder-engine --}"

imp() { $ENGINE import-esphome --from "$FROM" --esphome-version "$VERSION" --out "$OUT" "$@"; }

# Buses and hubs.
imp --kind bus uart spi
imp --kind bus --id one_wire gpio.one_wire
imp ads1115 status_led
imp --list interval

# Sensors (I2C, 1-wire, analog, SPI, UART, pulse/energy).
imp dht.sensor dallas_temp.sensor aht10.sensor sht3xd.sensor sht4x.sensor scd4x.sensor bh1750.sensor \
    ads1115.sensor ina219.sensor adc.sensor hx711.sensor hlw8012.sensor ntc.sensor max31855.sensor pmsx003.sensor

# Output and time.
imp ledc.output sntp.time
