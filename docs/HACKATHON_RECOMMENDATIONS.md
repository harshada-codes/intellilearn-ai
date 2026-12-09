# FR-11 Hackathon Recommendations

The Phase I report calls for relevant hackathons and technical events in Table 3.1. On the original app at port 3000, Students can browse from **Hackathon Recommendations** in the workspace navigation. Open and upcoming listings can receive a recommendation based on matches with FR-08 technical skills and verified competencies, Academic Profile interests and career goals, and FR-09 preferred career paths. The card explains each match and displays the organizer's eligibility criteria for the Student to check.

## Catalog management

Use **Manage Hackathons** in the Administrator workspace. Verify each listing against the organizer's own website or its official registration platform. Enter the actual registration deadline with its published UTC offset. Use a blank opening time for a verified record only when the organizer confirms that registration is already open or closed. Use the early closure checkbox when confirmed by the source. Each verification records the review time and the Administrator who reviewed it. Use skills and topic tags that suit the published tracks and add FR-08 benchmark codes only for directly relevant paths.

The Student listing shows the registration window in India Standard Time. Upcoming means a confirmed opening time is still in the future. Open means the window has begun and the deadline has yet to arrive. The deadline or an organizer-confirmed early closure produces Closed. Saving with the verification checkbox cleared withdraws the listing from discovery. Students who already bookmarked it see an Unverified entry with no registration links and can remove the bookmark. Use the same record to publish a correction so existing bookmarks retain their target. The catalog is reviewed manually.

## Initial catalog

The following two events were checked on 9 December 2026 and imported into the original local catalog. The versioned reference import is optional and preserves existing edits for the same registration URL.

- **HackSprint 3.0** has an online preliminary round and a shortlisted in-person finale in Coimbatore. Its Devfolio schedule publishes the registration cutoff. [Organizer and eligibility](https://www.hacksprint.tech/) · [Registration schedule](https://hacksprint-3.devfolio.co/schedule)
- **Cosmo Hacks 2026** is an online event for students aged 13 and over. The organizer's Devpost listing confirms that registration remains open through the submission deadline. [Registration and schedule](https://cosmohacks.devpost.com/) · [Eligibility and rules](https://cosmohacks.devpost.com/rules)

## Local verification

With the original local app and Supabase running and Chrome installed, run `node --test tests/hackathons/model.mjs` and `node --env-file=.env.local tests/hackathons/application.mjs`. The signed-in check uses temporary local accounts and a temporary opportunity which it removes afterward.
