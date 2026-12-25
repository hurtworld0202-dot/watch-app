# Watch Chats

Read-only Beeper client for the Amazfit T-Rex 3: chats, messages and photos on the watch.

- `app-side/` runs inside the Zepp app on the phone: signs in to Beeper, decrypts, shrinks photos.
- `app-service/` keeps running on the watch and shows a notification for every new photo.
- `page/` runs on the watch. `setting/` is the sign-in screen in the Zepp app.
- Sign-in details are typed only in the Zepp app. Never put them in this public repository.
- Every push builds an install file on the `builds` branch.
