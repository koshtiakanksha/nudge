# Next steps

The student app (This week, Plan, Setup) is finished on `student-runway`. Next: get it live, make it phone-friendly, then tidy the signed-in app.

1. **README and pull request text.** Lead with the student app and how the numbers work. Move the signed-in app to its own section.
2. **iPhone test.** Date pickers, adding a purchase, Export and Import. Fix what turns up, with tests where they fit.
3. **Go live.** Merge into `main`, then check `/`, `/quick` and `/login` on the live site.
4. **Add to Home Screen.** An icon and name, opening full screen like an app. No account, no notifications. A short note in Setup on how to add it.
5. **Signed-in app fixes.**
   - Dates can show a day early in US time zones (`frontend/lib/format.ts`).
   - Today says "Bills still coming $0" while Bills lists Spotify.
   - Today and Forecast show different month-end totals; use one calculation for both.
   - The frontend Docker build copies a `public` folder that doesn't exist.

## Checks

- Every step: frontend tests, type check and a phone-size check of any screen that changed.
- Steps 4 and 5: also a production build. Step 5: also the backend tests.
