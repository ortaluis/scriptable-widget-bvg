# BVG – Closest Stop

A [Scriptable](https://scriptable.app/) widget for iPhone and iPad. The widget shows the next departures at the Berlin public transport (BVG) stop that is closest to you.

```
U Alexanderplatz                  Stand 10:14
M4   S Hackescher Markt             vor 1 min
M6   S Hackescher Markt              < 1 min
M5   Zingster Str.                  in 3 min
300  S+U Warschauer Str.            in 6 min
                          [↻ Aktualisieren]
```

A medium widget shows 4 departures. A large widget shows 12 departures.

## Requirements

- iOS or iPadOS 17 or later
- The [Scriptable](https://scriptable.app/) app
- Location access for Scriptable, only for the closest stop

## Installation

1. Copy `BVG - Closest Stop.js` to the Scriptable folder in iCloud Drive.
2. Run the script one time in the Scriptable app, then allow location access. The app shows nothing.
3. Open **Settings › Privacy & Security › Location Services › Scriptable**, then select **While Using the App or Widgets**.
4. Add a medium or large Scriptable widget to the Home Screen.
5. Touch and hold the widget, tap **Edit Widget**, then set **Script** to "BVG - Closest Stop".

## Use

- **Refresh:** The minutes change only when iOS refreshes the widget. To get the correct minutes, tap **Aktualisieren**.
- **Old data:** `⚠` in the header shows that the BVG API did not answer. The widget then shows the last saved departures.
- **Fixed stop:** Type a stop ID in the **Parameter** field of the widget, for example `900003201` for S+U Berlin Hauptbahnhof. To show the closest stop again, clear the field.

To find a stop ID, run this command and copy the `id` field:

```bash
curl -s "https://v6.bvg.transport.rest/locations?query=Alexanderplatz&results=3&poi=false&addresses=false"
```

## How the widget selects the stop

The widget looks for a new stop only after you move more than 200 m. It does not use a location with an accuracy of more than 500 m. If the widget has no location, it uses the last stop. If there is no last stop, it uses S+U Berlin Hauptbahnhof.

To change these values, edit `MOVE_M`, `MAX_ACCURACY_M` and `DEFAULT_STOP` at the top of the script.

## Privacy

The widget sends your coordinates, with an accuracy of 100 m, to `v6.bvg.transport.rest`. The transport.rest community project operates this server, not BVG. A widget with a fixed stop does not send coordinates.

## Limits

- The minutes do not change between refreshes, because a widget script cannot run between refreshes.
- At a large station, the closest stop can be only the tram stop or only the bus stop.
- The widget does not support the small size.

## License

MIT. Refer to [LICENSE](LICENSE). This project has no connection to BVG.
