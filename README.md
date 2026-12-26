<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="174" height="28"></a>

# Layover

A personal blog for 1 writer. It looks like a printed bus timetable, and every piece is a stop on 1 line.

The sample writer is Denise Kowalczyk, who isn't a real person. She drives a bus in Pittsburgh and writes during the 11-minute layover at the end of her route.

- **The line** (`/line`): the whole archive as 1 route. It bends when the season changes, and each topic is a branch.
- **I have 6 minutes**: picks 1 to 3 pieces that fit your time and that you haven't read.
- **Layover mode**: an 11-minute writing clock that shows the page, 1 line, and the time that's left.
- **Written on the way**: replays how a piece was written, in 20 seconds. It's off unless the writer turns it on for that piece.
- **The writer's room** (`/dashboard`): drafts, versions, photos, private letters, the reader list, and import and export.
- **The demo** (`/demo`): the same room with sample drafts. It keeps everything in the visitor's own browser.

## Make it yours

1. Open `src/config.ts`. Change `owner` to your email address, then change the name, the writer, the time zone, and the topics.
2. Start the site and go to `/sign-up`. Use the owner's address, choose a password, and enter the 6-digit code from the email.
3. Write something and publish it. The sample pieces step aside when your first piece goes out.

Only the address in `owner` can have an account, and only after it's confirmed. Everyone else is told that this site has 1 writer. Set `owner` before you publish the site.

Everything else you might change is in the same file: colors for day and night, fonts, the length of a layover, every limit, and which parts are on. To hide the sample pieces before you publish anything, set `showSamples` to `false`.

## The sample pieces

Each sample piece is a Markdown file in `content/pieces`. The file name is its address: `teeth.md` is at `/pieces/teeth`. To replace one, edit its file. To remove one, delete its file.

```markdown
---
title: Teeth
stop: Garage
date: October 5
year: previous
time: 12:15 AM
topic: left
summary: In 18 years I have turned in 4 sets, and only 1 of them had a sense of humor.
---

Everybody wants to know the strangest thing I ever found on the bus.
```

- `year` is `latest` or `previous`. `latest` means the last time that date came around, and `previous` means the year before that. This keeps the samples within the last 2 years. You can also write a full date, like `date: May 14, 2026`, and leave out `year`.
- `topic` is the `id` of a topic in `src/config.ts`.
- `photo` and `alt` are optional and go together. Put the photo in `content/photos`, run `pnpm photos`, and write its file name after `photo:`.
- `replay: yes` turns on "Written on the way." Its versions are in `content/versions`, in a file with the same name.

The text is ordinary Markdown with 2 additions: `[^1]` for a footnote, with `[^1]: The note.` on its own line, and `>> ` at the start of a line for a pull line.

The drafts in the demo are in `content/drafts`.

## Writing

The editor looks like the finished page. Typing Markdown works, and pasting from a document keeps its structure and drops its styles.

- It saves as you write and says when. If the connection drops, the text stays in your browser and is sent later. If 2 tabs change the same piece, you choose which copy to keep, and the other one stays under Versions.
- After a piece is out, changes you make to it go live as you type.
- Publish now or on a date. A piece with a date isn't shown in any page, feed, sitemap, search result, or link preview before its time. Nothing has to run at that moment, so there are no scheduled tasks.
- Photos can be JPEG, PNG, or WebP, up to 10 MB. The browser resizes them and removes the location and camera data before they are uploaded.
- A draft link is private and can be turned off. Search engines are told not to list it.
- Files brings in a zip or a folder of Markdown files, and takes everything out the same way.

## Readers and email

**This site never emails your readers about a new piece.** It keeps the list, and you send the letter from an email tool you like:

1. Export the confirmed readers as a CSV file and add it to your email tool.
2. Open the piece, press "Email copy," and paste the HTML or the plain text into the tool.
3. Put each reader's `leave_link` from the CSV file in the letter, so they can leave this list too.

People who left are never in an export. If someone leaves after an export, the Readers page tells you to take them out of your email tool.

The site sends only these emails:

| Email | To |
| --- | --- |
| A code to confirm the address, or to reset the password | The owner |
| A link to confirm a sign-up, good for 48 hours | The person who signed up |
| A new letter. Letters within 60 minutes of each other come in 1 message | The owner |

It sends at most 50 a day in total, counted in the database, and keeps 10 of those for the owner's codes. Letters held back for the 60 minutes go out with the next visit to the site after that, because there are no scheduled tasks. Your Layerwise plan may have a lower daily limit.

## Commands

```bash
pnpm dev            # run the site
pnpm db:migrate     # prepare the local database
pnpm test           # run the tests
pnpm check-types    # check types
pnpm lint           # look for mistakes
pnpm build          # build for publishing
pnpm photos         # make the sizes of the sample photos
```

## Where things are

| Path | What it is |
| --- | --- |
| `src/config.ts` | Everything a new owner changes |
| `content/` | The sample pieces, drafts, versions, and photos |
| `src/server/library.ts` | The only way public pages read pieces. It leaves out drafts and anything before its time |
| `src/server/writer.ts` | Everything the room can do. `runWriterAction` checks for the owner on every request |
| `src/room/` | The writer's room and the demo |
| `src/styles/` | `design-system.css` holds the tokens, and the other files hold the pages, the line, and the room |
| `src/db/schema.ts` | The database tables |
| `tests/` | The tests. They use a real, empty D1 database |

## Fonts

Both are self-hosted and licensed under the [SIL Open Font License 1.1](https://openfontlicense.org).

- [Special Gothic](https://fonts.google.com/specimen/Special+Gothic) by Alistair McCready, for titles, times, and stops
- [Literata](https://fonts.google.com/specimen/Literata) by TypeTogether, for reading

## Photos

All 13 are in the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) and were first shared on Unsplash. They were cropped and resized for this site. None of the people in them have anything to do with the stories.

| File in `content/photos` | Piece | Author | Source | License |
| --- | --- | --- | --- | --- |
| `bridge-first-sun.webp` | The bridge is longer in June | Willie Fineberg | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:10th_Street_Bridge,_Pittsburgh,_United_States_%28Unsplash%29.jpg) | CC0 1.0 |
| `candle.webp` | Open flame | Daiga Ellaby | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Hands_%28Unsplash%29.jpg) | CC0 1.0 |
| `fog-and-a-gentleman.webp` | Fog, and a gentleman | Shane Rounce | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Misty_Suburban_Neighborhood_%28Unsplash%29.jpg) | CC0 1.0 |
| `fogged-window.webp` | The window writes back | Pedro Gabriel Miziara | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Rain,_public_transport,_Miziara_2016.jpg) | CC0 1.0 |
| `green-coat.webp` | A small person in a green coat | Rhendi Rukmana | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:A_Weather_%28Unsplash%29.jpg) | CC0 1.0 |
| `last-shelter.webp` | The last shelter | Samuel Foster | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Samuel_Foster_2017_%28Unsplash%29.jpg) | CC0 1.0 |
| `mittens.webp` | A mitten and a glove | freestocks.org | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:We_went_to_the_cabin_%28Unsplash%29.jpg) | CC0 1.0 |
| `shoes-on-the-floor.webp` | Everybody’s shoes | Matthew Henry | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Matthew_Henry_2015-01-22_%28Unsplash%29.jpg) | CC0 1.0 |
| `snow-crossing.webp` | Snow, by ear | Osman Rana | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Federal_Street_during_snow,_March_2017_%28Unsplash_D3M9PyOeY90%29.jpg) | CC0 1.0 |
| `street-steam.webp` | The 5 AM regulars | Andrew Kambel | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Delivery_truck_at_sunrise_%28Unsplash%29.jpg) | CC0 1.0 |
| `two-umbrellas.webp` | 2 umbrellas on the city steps | Luca Bravo | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Stay_Dry_%28Unsplash%29.jpg) | CC0 1.0 |
| `umbrella-at-the-door.webp` | The umbrella that would not fold | Todd Diemer | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Umbrella_California_St_rain_%28Unsplash%29.jpg) | CC0 1.0 |
| `window-seat.webp` | The window seat | Dan Bøțan | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Woman_looking_out_bus_window_%28Unsplash%29.jpg) | CC0 1.0 |
