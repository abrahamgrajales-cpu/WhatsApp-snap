# WhatsApp-snap 💗

**Our Chat, By the Numbers** — turn a WhatsApp conversation into a colorful,
romantic, analyst-grade data snapshot: message timelines, a when-we-talk
heatmap, top emoji, a word cloud, a "love, quantified" counter, and a
milestone timeline.

It's a single static site — `index.html` + `styles.css` + `app.js` — with
zero build step and zero dependencies.

## Try it

Open `index.html` in a browser (or serve the folder with any static server,
e.g. `python3 -m http.server`), then either:

- click **"Try it with sample data first"** to see it with fictional demo data, or
- export your own WhatsApp chat and drop it in.

### How to export a WhatsApp chat

1. Open the chat in WhatsApp.
2. Tap the chat name → **Export Chat**.
3. Choose **"Without Media"** (media isn't needed and keeps the file small).
4. Save/share the resulting `.txt` (or `.zip` containing `_chat.txt`) to a
   place you can open it from, then either drag it into the page or paste
   its text into the "paste the exported text instead" box.

Both the Android (`12/03/24, 9:41 PM - Name: message`) and iOS
(`[12/03/2024, 21:41:05] Name: message`) export formats are supported, in
both 12-hour and 24-hour time.

## Privacy

Everything runs **entirely in your browser**. The chat file is parsed with
plain JavaScript on your device — nothing is uploaded, logged, or sent to
any server. You can verify this by reading `app.js`: there is no `fetch`,
`XMLHttpRequest`, or network call other than the app loading its own local
`sample-chat.txt` for the demo button.

Because a chat export is sensitive, avoid committing your own exported
`.txt`/`.zip` file into this (or any) git repository.

## What it shows

- **Stat tiles** — total messages, days spanned, longest daily streak, words
  typed, emoji sent, "love you" moments.
- **Messages over time** — a monthly line chart per person.
- **When we talk** — an hour × weekday activity heatmap.
- **Who starts it?** — a donut of who sends the first message of the day.
- **Reply speed** — median time-to-reply per person.
- **Top emoji** and a **word cloud**, colored by who uses them most.
- **Love, quantified** — counts of romantic phrases (English + Spanish)
  like "love you", "te amo", "mi amor", "cariño", etc.
- **Milestones** — first message, busiest day, longest message, most emoji
  in one message, first "love you" moment, most recent message.

If the auto-detected day/month order ever looks wrong for your locale, the
parser's `dateOrder` can be forced to `"MDY"` or `"DMY"` (see `parseChat` in
`app.js`).

## Design

Charts are hand-rolled SVG (no charting library) using a palette validated
for colorblind-safe categorical separation, contrast, and lightness bands —
see the palette values at the top of `styles.css`. Both light and dark mode
are fully styled.
