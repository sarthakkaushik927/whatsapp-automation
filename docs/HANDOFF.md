# Stand-In handoff

## Requested outcome

Complete the desktop app and shared server. Ship a white-and-green, boxy dashboard. Let an owner create or edit the agent from scratch with an in-app form and a side chat powered by the same configured API key and selected models. Publish one GitHub Pages site for personal WhatsApp auto-replies, with the free price and desktop download links. Run checks affected by the changes and use GitHub Actions for checks that require unavailable local environments.

## Agent editor design

- The persona form edits the agent name, custom instructions, owner context, voice, language, length, emoji, style rules, examples, and fallback replies.
- The side chat sends the draft persona and the owner’s request to the active AI provider. Apply model selection and failure handling shared with the reply engine. Ask the model for a concise explanation and a structured persona patch.
- Sanitize the patch and preserve the identity of the open persona. Present the proposed fields in the sidebar. Applying a proposal updates the form. Saving commits the persona. Provide an unsaved preview that produces one sample reply inside the app.
- Keep the fixed AI disclosure ahead of model calls and outside editable persona settings.
- Use a white background for panels and green for navigation, actions, selection, and status. Use simple rectangular sections and a stacked layout on narrow screens.

## Delivery and verification

- Existing checks cover API-key entry, fetching and selecting models, the selected-model reply, AI disclosure, initial configuration, persona creation, local server authentication and release metadata. Expand Playwright for the side chat and unsaved preview using a mock provider.
- Treat Windows installer creation, Windows updater swap and rollback, Docker engine, Postgres and a real WhatsApp login as separate verification items. Docker Desktop currently returns a local engine error after a WSL distribution change. Leave Kali and WSL configuration alone during application work.
- Publish only the static site to the Pages source branch. Send application changes to a separate verification branch until checks pass. Keep real provider keys, session data, private personas and message content out of GitHub.
- The Pages address is [https://sarthakkaushik927.github.io/whatsapp-automation/](https://sarthakkaushik927.github.io/whatsapp-automation/). Its source is `gh-pages`. The main app workspace remains in `whatsapp-automation/` and CI is intended for `stand-in/verification`.
- Keep final test outcomes and any blocked checks in [STATUS.md](STATUS.md).
