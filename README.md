# Study desk

A private study desk: plan, hour by hour progress, notes with Apple Pencil, break timer, calendar reminders and a map of what was learned. It is a static site. The code is public. The data is not: it lives in a Firestore database that answers to one Google account only.

Built with Preact, TipTap and Firebase on their free tiers. No server, no analytics.

## Run it

```
npm install
npm run dev      # http://localhost:5270/study-desk/ with test data kept in this browser, no sign-in
npm test         # unit tests
npm run e2e      # browser tests, needs Chrome and `npx vite --port 5271` running
npm run build    # production build, with sign-in
npm run deploy   # builds and pushes the site to the gh-pages branch
```

## Use it for yourself

1. Create a Firebase project on the free plan. Turn on Google sign-in and a Firestore database.
2. Turn on the Google Calendar API and create an OAuth web client. Add your site address as origin and redirect address.
3. Put your own values in `src/config.ts`. These values are public by design. Never add a client secret.
4. Publish this rule, with your own address in place of the example:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{doc=**} {
      allow read, write: if request.auth != null
        && request.auth.uid == uid
        && request.auth.token.email == 'you@example.com'
        && request.auth.token.email_verified == true;
    }
  }
}
```

The rule is what keeps the data private. The sign-in page alone would not.

## How it is put together

- `src/schedule.ts`: lays lessons into the daily time blocks. Pure functions, tested.
- `src/ink/`: drawing. Strokes are stored as points and tied to the paragraph they were drawn on. Only the part of the page on screen owns a canvas.
- `src/note/`: the text editor.
- `src/store.ts`: one small interface over Firestore, with a browser-only version for development.
- `src/ui/`: the pages.
