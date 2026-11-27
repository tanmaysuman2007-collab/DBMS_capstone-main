# Student Placement Management System (DBMS Capstone)

A simple, functional placement dashboard built with **Node.js, Express and MongoDB**.

## Features
- Student, company and job-opening records
- Apply students to jobs, with CGPA eligibility validation
- Application status updates
- Record final placements
- Dashboard counts and placement reports
- MongoDB collections for students, companies, jobs, applications and placements
- Unique indexes for student emails, duplicate applications and student placements

## Run

1. Install Node.js and MongoDB, or create a MongoDB Atlas cluster.
2. Install packages:
   ```bash
   npm install
   ```
3. Create a `.env` file with your MongoDB connection:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017
   MONGODB_DB=placement_db
   PORT=3000
   ```
   For Atlas, set `MONGODB_URI` to your cluster connection string.
4. Start:
   ```bash
   npm start
   ```
5. Open **http://localhost:3000**

The server creates the `students`, `companies`, `jobs`, `applications` and `placements` collections and their unique indexes on startup. The old `database.sql` file is a legacy MySQL schema and is not used by the MongoDB app.

## Important
This is a college project/demo, not a production system. It does not include authentication, role permissions, or deployment hardening. Never expose it publicly with real student data as-is.
