UNIPREP UPDATE — REMEMBER LAST PAGE AND COURSE

This update adds two navigation conveniences:
1. UniPrep remembers the last section you visited and opens it after a refresh.
2. If the last section was a course's detail page, UniPrep reopens that same course, provided the course still exists.

Your existing courses, notes, topics, study materials, uploaded files, CBT questions, attempts, flashcards, timetable, GPA entries, and dark-mode preference are not reset or migrated. The update adds only one small localStorage entry: uniprep-last-view.

INSTALLATION (Windows / VS Code)
1. Close the UniPrep browser tab.
2. Open your UniPrep project folder in File Explorer or VS Code.
3. Make a backup copy of your current index.html, style.css, and script.js first.
4. Extract this ZIP file.
5. Copy the three files (index.html, style.css, script.js) into your UniPrep project folder and choose Replace when Windows asks.
6. Reopen index.html in your browser (or restart your local server).

IMPORTANT
- Do not clear browser data, localStorage, or IndexedDB.
- Do not delete your existing UniPrep backup folder.
- The app remains local-first; this feature does not add login or cloud sync.
- If you were in the middle of a timed CBT test, refreshing still ends that in-progress test; this update remembers the CBT section, not the live timer or unfinished answers.
