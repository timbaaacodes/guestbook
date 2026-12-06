# The Munich House Guestbook

A mobile-first, static Digital Guestbook for friends and family, ready for **GitHub Pages**. Runs 100% client-side with `localStorage` while keeping persistence isolated in `StorageService` (`js/api.js`) for a clean V2 cloud swap (Firebase or Supabase).

## Highlights

- **Instant Friends & Family Publishing:** No approval queue — passing the 4-digit Secret House PIN (`1234`) publishes entries live immediately.
- **Background Photo Wallbook & Multi-Photo Chapters:** Guests can upload up to 6 photos per entry (auto-resized to 800px JPEG via HTML5 Canvas). All uploaded photos form a Polaroid Wallbook mosaic behind the feed, with a **Wallbook** peek mode and tap-to-zoom Lightbox.
- **Sequential Page Order:** Entries stay in chronological guestbook order (`#01 → #02 → #03...`) with real-time search.
- **Hidden House Lore Gadgets:** Expandable **🤫 House Lore** drawer + random tip button (featuring curated insider notes like Sascha's espresso martini), editable in Host Admin.
- **Munich Questionnaire:** Opens with *"Before leaving: Would you now move to Munich?"* and *"What food did you like the most and would recommend to fellow friends?"*.

## Quick Start

- **Local preview:** `python3 -m http.server 8765` → open `http://localhost:8765/`
- **GitHub Pages:** Push to GitHub and enable **Settings → Pages → Deploy from branch (`main` / `/root`)**.

## Default Demo PINs

- **Guest House PIN:** `1234`
- **Host Admin PIN:** `9999`
