# Kickoff — Worldglass in Claude Code

Everything runs inside WSL. Repo: `~/Desktop/projects/lilworld`.

## 1. Install in WSL (once)

```
sudo apt update && sudo apt install -y git unzip gh
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash - && sudo apt install -y nodejs
gh auth login
```

Check: `git --version`, `node -v`, `gh auth status`. Repo must be public for free GitHub Pages.

## 2. Add the kit

Download lilworld-kit.zip in Windows, then in WSL:

```
cd ~/Desktop/projects/lilworld
unzip /mnt/c/Users/<your-windows-username>/Downloads/lilworld-kit.zip -d .
ls -a   # CLAUDE.md, KICKOFF.md, docs/, .claude/
```

## 3. Review

Edit DESIGN.md until it matches what you want. Then:

```
git add . && git commit -m "docs: project plan and Claude Code config" && git push
```

## 4. Decide D5 (start era)

Update DECISIONS.md before M1. (M0 doesn't need it.)

## 5. Build loop

For each task:

1. `claude` (new session per task keeps context small and cheap)
2. `/next` → answer its questions, approve or adjust the plan
3. Let it build. Test it in the browser if it's visual (`npm run dev`)
4. `/ship` → review the PR on GitHub → merge when CI is green

## Rules of thumb

- **Be specific when you redirect.** "The province panel should show population too" beats "that's not right".
- **Fix the source, not the symptom.** If Claude repeats a mistake, add a rule to CLAUDE.md. If the design was wrong, fix DESIGN.md first.
- **Too big?** If a plan touches more than ~5 files, tell it to split the task.
- **Never merge red CI.**
- **Use `/clear`** if a session drifts. All state lives in the repo, so nothing is lost.
