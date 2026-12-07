---
tags: [weather, wttr, open-meteo, api, units]
related_skills: [hermes-ui-plugins]
---

# Weather APIs for plugins (no key, browser-side)

Outbound network from the terminal on this host is flaky (curl often dies mid-connection, DNS resolution fails on some hosts). Do NOT rely on `curl`/`web_extract` to verify a weather API — verify by running the mapping logic in Node against a JSON saved from an earlier working fetch, or ship the fetch to the browser where it runs client-side. Both APIs below are CORS-open (`Access-Control-Allow-Origin: *`) so a plain `fetch` from the plugin works.

## Primary: wttr.in

URL: `https://wttr.in/LAT,LON?format=j1&lang=ru` — query by coordinates, not by city name (Russian city names geocode to the wrong place).

Response shape (verified): `current_condition[0]` with `temp_C`, `FeelsLikeC`, `humidity` (%), `windspeedKmph` (km/h — divide by 3.6 for m/s), `winddir16Point`, `pressure` (hPa — multiply by 0.75006 for мм рт. ст., do NOT divide), `uvIndex`, `visibility`, `weatherCode` (WW code), `lang_ru[0].value` (Russian description). `weather[]` = 3 days; each day has `maxtempC`, `mintempC`, and `hourly[]` with `time` ("0000"–"2100" in 3h steps), `chanceofrain` (%), `weatherCode`.

Weather code map (subset verified in use): 110 ☀️ Ясно, 119 ☁️ Облачно, 122 ☁️ Пасмурно, 176 🌥️ Малооблачно, 227 🌨️ Снежные облака, 263/266 🌦️ Морось (ночью), 281/557 🌨️ Снег (ночью), 317 🌧️ Дождь со снегом, 620 🌧️ Гроза, 622 ⛈️ Гроза. Fallback: match `lang_ru` text for «ясно» → ☀️, else 🌤️ + description.

For a midday icon use `hourly` with `time==='1200'`; rain probability for the day = max of `chanceofrain` over that day's hours.

Retry: 3 attempts, ~25 s timeout per fetch (AbortController); the API is occasionally slow from this network.

## Fallback: Open-Meteo

`https://api.open-meteo.com/v1/forecast?latitude=…&longitude=…&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto` — up to 7 daily points, WMO weather codes (0/1 clear, 2/3 overcast, 45/48 fog, 51–67 drizzle/rain, 71–82 snow, 95–99 thunder — map to the same emoji set), `wind_speed_10m` in m/s. No pressure/UV in this call — render those metrics as «—» when null. Same units discipline: Open-Meteo wind is already m/s, do not multiply.

## Units gotcha (cost a bug)

wttr.in: wind km/h, pressure hPa. Open-Meteo: wind m/s, no pressure. The two sources must go through a mapping function that normalizes to (m/s, мм рт. ст.) — never display raw values from either source.

## Testing pattern that works

1. Fetch the API once into a local JSON file (browser or one lucky curl).
2. Run the plugin's exact mapping/HTML code in `node -e` against that file and print the resulting rows — verifies icon maps, day aggregation, unit math without touching the network.
3. `node --check` the plugin file.

Never claim the widget renders correctly based on syntax check alone — say explicitly what was verified (mapping logic) vs not (live DOM).
