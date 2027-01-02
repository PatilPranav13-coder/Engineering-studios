# Drone arm usability pilot

This is a test kit. The blank rows represent space for observations. There are no participant results yet.

## First plate pilot

For the separate beginner exercise, recruit five people who have never seen the application. Follow the consent and privacy steps below. Start each session at the 0.15.2 start screen in a clean profile. Give each participant only the [plate task](Plate-task.txt) and observe without hints. Let them stop whenever they wish. Record the first hesitation and elapsed time in a private copy of [Plate observations](Plate-observations.csv). Mark assisted steps separately. Check the exported STEP file for one 80 × 40 × 6 mm solid with two 8 mm through holes. Keep the results separate from the arm workflow sessions. Prioritise repeated obstacles, then retest with new participants.

## Before a session

Invite five to ten students, hobby drone builders or small-team hardware engineers. Include people new to desktop CAD. Record the app version and start the installed app with a clean test profile and an empty output folder. Keep the solved project, video and reports out of sight.

Explain what notes you will keep and get the participant's permission to observe. Obtain separate permission before recording anything. Keep raw notes and completed forms outside the public repository. Use participant codes without names.

## During the session

Give the participant only the [task](Participant/Task.txt) and [arm STEP](Participant/Rear%20right%20arm.step). Use the same starting conditions for everyone. Allow up to 20 minutes. They can stop whenever they choose.

Avoid demonstrating controls or correcting mistakes. Ask what they expected when they get stuck. Record the first obstacle, the time and the next action in a private copy of [Observations.csv](Observations.csv). Mark each observed step as independent, assisted or incomplete. If help is requested and given, record the exact hint and when it happened. Leave unobserved steps blank.

At the end, ask how easy the task was on a scale of 1 to 7, from very difficult to very easy. Ask which result they would trust and what they would change first.

## Observer checks after the session

| Step | What to check |
| --- | --- |
| Import | One solid arm, approximately 121.7 mm along local X |
| Support | Flat root at X = 0, restrained in all directions |
| Load | Total of +8 N in local Z on the four motor bore walls, approximately −8 N Z reaction |
| Mesh | Three distinct meshes ending at 4 mm |
| Interpretation | Peak displacement about 0.437 mm. Peak stress changes about 44% on the final refinement. A confident strength conclusion needs investigation. |
| Vibration | First mode about 221 Hz. Two blades cross it near 6,625 rpm. Motor mass and damping are excluded. The crossing does not predict amplitude. |
| Project | Reopen the editable project and verify both study summaries |
| Export | Reimport the STL in a slicer set to millimetres. Check arm count and scale. |

The references are numerical and allow for some mesh variation. The task does not establish physical performance.

## Choose the next change

Group first obstacles by workflow step. Count independent completions separately from assisted ones. Report the number observed for each step as the denominator. Flag misleading engineering conclusions first, then repeated blockers and delays. Retest the highest priority fix with new participants. The [workflow feedback form](https://github.com/PatilPranav13-coder/Engineering-studios/issues/new?template=arm-workflow.md) accepts an anonymised summary.
