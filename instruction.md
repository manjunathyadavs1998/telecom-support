# Set up and run the application on Windows

This guide starts a clean checkout of the latest merged `main`. It builds the frontend once, packages that build into the Spring Boot JAR once, then runs the packaged app at `http://localhost:8080`.

## Prerequisites

- Windows 10 or 11, Git, Docker Desktop, JDK 21, Node.js 22, and PowerShell.
- Docker Desktop running with its Linux container engine.
- Internet access for the first dependency and container downloads.

Check the tools:

```powershell
git --version
java -version
node --version
npm.cmd --version
docker --version
```

## Get the merged application

Choose a folder for the checkout. The example uses `D:\\work\\telecom-support`.

```powershell
New-Item -ItemType Directory -Force D:\\work | Out-Null
git clone https://github.com/manjunathyadavs1998/telecom-support.git D:\\work\\telecom-support
Set-Location D:\\work\\telecom-support
git switch main
git pull --ff-only origin main
```

If the repository is already cloned, use `git status` first. Preserve any local changes, then fetch and fast-forward to `origin/main`.

## Configure local MySQL

Create the local environment file from the development example:

```powershell
Copy-Item .env.example .env
```

The example credentials are development-only. Keep `.env` local and out of commits. Start MySQL and wait until its health check passes:

```powershell
docker compose up -d --wait mysql
docker compose ps
```

## Install frontend dependencies

Run once per checkout, or again after `frontend/package-lock.json` changes:

```powershell
Set-Location D:\\work\\telecom-support\\frontend
npm.cmd ci
Set-Location ..
```

## Build the frontend once

The project check script runs Node in a Linux container, which avoids Windows restrictions on native Node tools:

```powershell
bash scripts/check-frontend.sh build
```

This command requires Docker. It creates `frontend/dist`.

## Package the backend and built frontend once

Run from the repository root. Maven copies `frontend/dist` into the Spring Boot JAR:

```powershell
Set-Location D:\\work\\telecom-support
backend\\mvnw.cmd -f backend\\pom.xml -Pfrontend -DskipTests package
```

The packaged application is `backend/target/support.jar`.

## Start the application

In the same PowerShell terminal, load the database settings from `.env` without printing the passwords:

```powershell
Get-Content .env | ForEach-Object {
    if ($_ -match '^(DB_URL|DB_USERNAME|DB_PASSWORD)=(.*)$') {
        [Environment]::SetEnvironmentVariable(
            $Matches[1], $Matches[2].Trim().Trim('"'), 'Process'
        )
    }
}
java -jar backend/target/support.jar --spring.profiles.active=dev
```

Wait for the log message `Started SupportApplication`, then open [http://localhost:8080](http://localhost:8080). The dev profile applies migrations and loads development seed data.

## Sign in and check the UI

Seeded development users use password `Password@123`. The development OTP for inbound verification is `123456`.

| Workspace | User | Suggested check |
|---|---|---|
| Customer | `+919800000001` | Home, new request, request history, payment history |
| Inbound agent | `IN001` | Search for a customer and verify them |
| Outbound agent | `OUT001` | Case queue, More filters, case status |
| Business analyst | `BUS001` | Analytics period and refresh |
| Business auditor | `AUD001` | Audit filters and export |

## Stop and restart

Stop the app with `Ctrl+C` in the terminal running the JAR. Stop MySQL while retaining its data with:

```powershell
Set-Location D:\\work\\telecom-support
docker compose stop mysql
```

For later starts, run `docker compose up -d --wait mysql`, load `.env` into the PowerShell process again, and run `java -jar backend/target/support.jar --spring.profiles.active=dev`. Rebuild only after pulling new source changes.

## Troubleshooting

- **Docker or MySQL is unavailable:** Start Docker Desktop, check `docker compose ps`, then retry `docker compose up -d --wait mysql`.
- **Port 3306 is occupied:** Stop the other local MySQL service or change the published port in `docker-compose.yml` and update the host and port in `DB_URL`.
- **Backend reports missing DB settings:** Load `.env` in the same PowerShell process that launches Java. Each new terminal needs the settings loaded again.
- **App changes do not appear:** Confirm you are viewing the JAR served on port 8080 and rebuild the frontend and JAR after pulling changes.
- **Frontend build cannot start Docker:** Docker Desktop must be running. The check script builds frontend assets in a Node container.
- **Do not use the `e2e` Spring profile for ordinary manual testing.** It resets its database at startup.
