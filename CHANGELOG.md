# Changelog

## 2.5.8
- MIT license added (`LICENSE`), with the bundled fonts' Open Font License notices in `public/fonts/LICENSE.txt`.

## 2.5.7
- README: describes the cyberpunk look and feel.

## 2.5.6
- Subtitle slightly smaller (13px on phones, up to 15.5px on desktop).

## 2.5.5
- Repository files: README rewritten for the current app, `.gitignore`, `.gitattributes`, `.editorconfig`, `.nvmrc`, this changelog.

## 2.5.4
- Larger subtitle (14px on phones, up to 17px on desktop).

## 2.5.3
- Removed the "To-do" tag from one-off cards; due labels remain.

## 2.5.2
- Fonts and the drag-and-drop library ship with the app; the page makes no outside requests (fixes Safari falling back to system fonts).
- Quick add collapsed behind a **+ Add** button at the right end of the tabs; closes with the button, ×, or Escape.
- Tab bar shrinks the button to "+" and tightens spacing when space runs out.
- Server: correct font MIME type; missing files return 404 instead of the app page.
- A section holding only to-dos shows "N open" instead of "0/0".

## 2.5.1
- Switching a task's Type to One-off shows its due date field immediately (it waited for the menu to lose focus, which never happened on phones).

## 2.5.0
- One-off to-dos with optional due dates, a Done view with Restore and Delete, and a To-do list type for sections.
- Quick add for parents (their sections) and the player (their own lists).

## 2.4.5
- Vacation mode tag stays on the same line as the date.

## 2.4.4
- Labels shorten to their short form only when the layout runs out of room, measured on screen.
- Fixed v2.4.3 hiding small buttons on desktop. (2.4.3 was withdrawn.)

## 2.4.2
- Turning vacation mode off takes effect immediately.

## 2.4.1
- Trends merged into the History tab; tighter tabs on phones.

## 2.4.0
- Trends: completion patterns over 2, 4 or 12 weeks; past vacation days don't count against the player.

## 2.3.0 – 2.3.2
- The player can create and edit their own sections and tasks (**My Lists**); parents see them as "<player>'s lists".
- "View as <player>" shows the My Lists tab.

## 2.2.0
- Vacation mode with per-section pausing and an optional end date.

## 2.1.0 – 2.1.2
- Roles: Admin, Parent, Viewer and a single Player; the Team tab.
- Favicon and phone home-screen icon.

## 2.0.0 – 2.0.3
- Checklist edition: points, rewards, penalties and streaks removed; High / Med / Low priorities, drag-to-rank, History.
- Last-seen times shown in each viewer's local time; "View as <player>" button; "Log in" heading.

## 1.x
- First versions as a points dashboard; self-hosted Node server with accounts, live updates, daily backups, time-zone-safe start dates and password reset without a terminal.
