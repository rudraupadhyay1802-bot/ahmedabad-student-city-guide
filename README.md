# Proximity: Ahmedabad Student City Guide

A web map that helps students new to Ahmedabad find places to stay, eat, study, travel and handle everyday needs near their campus.

**Live page:** https://rudraupadhyay1802-bot.github.io/ahmedabad-student-city-guide/

## Features

- Search for a college or locality, click the map, enter coordinates or use your live location
- Pick service categories and a search radius
- View places on a Leaflet map with marker clustering
- Get driving routes to a place
- View metro station details
- Export results as GeoJSON or CSV

## Live page and local backend

The live page is static. It queries OpenStreetMap (Overpass and Nominatim) directly and routes with OSRM.

These features need the backend running (see below): Smart Search in plain language, the Convenience Score, the density grid, and walking or cycling routing through the backend.

## Tech stack

- **Frontend:** HTML, CSS, JavaScript, Leaflet, Turf.js
- **Backend:** Node.js, Express
- **Database:** PostgreSQL with PostGIS

## Project structure

| Path | Contents |
| --- | --- |
| `index.html`, `script.js`, `style.css` | Frontend |
| `backend/` | API server, natural-language parser, OSM importer |
| `backend_db.sql` | Database schema and sample data |

## Run locally

You need Node.js 22 or newer and PostgreSQL with PostGIS.

1. Create a database named `proximity_db`.
2. Load the schema. **This drops and recreates the tables, so use an empty database.**

        psql -U postgres -d proximity_db -f backend_db.sql

3. Install the backend.

        cd backend
        npm install

4. Copy `.env.example` to `.env` and set your database password. `GEMINI_API_KEY` is optional.
5. Import OpenStreetMap data and start the server.

        npm run import:all
        npm start

6. In the project root, serve the frontend on port 5500 (for example with VS Code Live Server) and open it.

## Tests

    cd backend
    node nl-parser.test.js

## Data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
