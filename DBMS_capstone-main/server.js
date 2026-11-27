require('dotenv').config();
const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const path = require('path');

const app = express();
const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017');
const databaseName = process.env.MONGODB_DB || 'placement_db';

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

function objectId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function withId(document, field) {
  const { _id, ...data } = document;
  return { ...data, [field]: _id.toHexString() };
}

async function start() {
  await client.connect();
  const db = client.db(databaseName);
  const students = db.collection('students');
  const companies = db.collection('companies');
  const jobs = db.collection('jobs');
  const applications = db.collection('applications');
  const placements = db.collection('placements');

  await Promise.all([
    students.createIndex({ email: 1 }, { unique: true }),
    applications.createIndex({ student_id: 1, job_id: 1 }, { unique: true }),
    placements.createIndex({ student_id: 1 }, { unique: true })
  ]);

  app.get('/api/dashboard', async (req, res) => {
    try {
      const [studentCount, companyCount, jobCount, placedCount] = await Promise.all([
        students.countDocuments(),
        companies.countDocuments(),
        jobs.countDocuments(),
        placements.countDocuments()
      ]);
      res.json({ students: studentCount, companies: companyCount, jobs: jobCount, placed: placedCount });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/students', async (req, res) => {
    try {
      const rows = await students.find().sort({ _id: -1 }).toArray();
      res.json(rows.map(row => withId(row, 'student_id')));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/students', async (req, res) => {
    const { full_name, email, department, graduation_year, cgpa } = req.body;
    try {
      await students.insertOne({
        full_name,
        email,
        department,
        graduation_year: Number(graduation_year),
        cgpa: Number(cgpa)
      });
      res.redirect('/');
    } catch (e) {
      res.status(400).send('Could not add student: ' + e.message + ' <a href="/">Back</a>');
    }
  });

  app.get('/api/companies', async (req, res) => {
    try {
      const rows = await companies.find().sort({ _id: -1 }).toArray();
      res.json(rows.map(row => withId(row, 'company_id')));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/companies', async (req, res) => {
    const { company_name, industry, location } = req.body;
    try {
      await companies.insertOne({ company_name, industry, location });
      res.redirect('/');
    } catch (e) {
      res.status(400).send('Could not add company: ' + e.message + ' <a href="/">Back</a>');
    }
  });

  app.get('/api/jobs', async (req, res) => {
    try {
      const rows = await jobs.aggregate([
        { $lookup: { from: 'companies', localField: 'company_id', foreignField: '_id', as: 'company' } },
        { $unwind: '$company' },
        { $sort: { _id: -1 } },
        { $project: { company_name: '$company.company_name', company_id: 1, job_title: 1, package_lpa: 1, min_cgpa: 1, description: 1 } }
      ]).toArray();
      res.json(rows.map(row => withId(row, 'job_id')).map(row => ({
        ...row,
        company_id: row.company_id.toHexString()
      })));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/jobs', async (req, res) => {
    const { company_id, job_title, package_lpa, min_cgpa, description } = req.body;
    const companyObjectId = objectId(company_id);
    if (!companyObjectId) return res.status(400).send('Select a valid company. <a href="/">Back</a>');
    try {
      if (!await companies.findOne({ _id: companyObjectId })) {
        return res.status(400).send('Select a valid company. <a href="/">Back</a>');
      }
      await jobs.insertOne({
        company_id: companyObjectId,
        job_title,
        package_lpa: Number(package_lpa),
        min_cgpa: Number(min_cgpa),
        description
      });
      res.redirect('/');
    } catch (e) {
      res.status(400).send('Could not add job: ' + e.message + ' <a href="/">Back</a>');
    }
  });

  app.get('/api/applications', async (req, res) => {
    try {
      const rows = await applications.aggregate([
        { $lookup: { from: 'students', localField: 'student_id', foreignField: '_id', as: 'student' } },
        { $unwind: '$student' },
        { $lookup: { from: 'jobs', localField: 'job_id', foreignField: '_id', as: 'job' } },
        { $unwind: '$job' },
        { $lookup: { from: 'companies', localField: 'job.company_id', foreignField: '_id', as: 'company' } },
        { $unwind: '$company' },
        { $sort: { _id: -1 } },
        {
          $project: {
            student_id: 1,
            job_id: 1,
            applied_on: 1,
            status: 1,
            full_name: '$student.full_name',
            job_title: '$job.job_title',
            company_name: '$company.company_name'
          }
        }
      ]).toArray();
      res.json(rows.map(row => {
        const result = withId(row, 'application_id');
        return {
          ...result,
          student_id: result.student_id.toHexString(),
          job_id: result.job_id.toHexString(),
          applied_on: result.applied_on.toISOString().slice(0, 10)
        };
      }));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/applications', async (req, res) => {
    const studentObjectId = objectId(req.body.student_id);
    const jobObjectId = objectId(req.body.job_id);
    if (!studentObjectId || !jobObjectId) {
      return res.status(400).send('Select a valid student and job. <a href="/">Back</a>');
    }
    try {
      const [student, job] = await Promise.all([
        students.findOne({ _id: studentObjectId }),
        jobs.findOne({ _id: jobObjectId })
      ]);
      if (!student || !job) return res.status(400).send('Select a valid student and job. <a href="/">Back</a>');
      if (Number(student.cgpa) < Number(job.min_cgpa)) {
        return res.status(400).send('Student does not meet the job CGPA requirement. <a href="/">Back</a>');
      }
      await applications.insertOne({
        student_id: studentObjectId,
        job_id: jobObjectId,
        applied_on: new Date(),
        status: 'Applied'
      });
      res.redirect('/');
    } catch (e) {
      res.status(400).send('Application could not be created (possibly duplicate): ' + e.message + ' <a href="/">Back</a>');
    }
  });

  app.post('/api/applications/:id/status', async (req, res) => {
    const applicationId = objectId(req.params.id);
    const allowedStatuses = ['Applied', 'Shortlisted', 'Rejected', 'Selected'];
    if (!applicationId || !allowedStatuses.includes(req.body.status)) {
      return res.status(400).send('Invalid application or status.');
    }
    try {
      const result = await applications.updateOne(
        { _id: applicationId },
        { $set: { status: req.body.status } }
      );
      if (!result.matchedCount) return res.status(404).send('Application not found.');
      res.redirect('/');
    } catch (e) {
      res.status(400).send(e.message);
    }
  });

  app.post('/api/placements', async (req, res) => {
    const studentObjectId = objectId(req.body.student_id);
    const companyObjectId = objectId(req.body.company_id);
    if (!studentObjectId || !companyObjectId) {
      return res.status(400).send('Select a valid student and company. <a href="/">Back</a>');
    }
    try {
      const [student, company] = await Promise.all([
        students.findOne({ _id: studentObjectId }),
        companies.findOne({ _id: companyObjectId })
      ]);
      if (!student || !company) {
        return res.status(400).send('Select a valid student and company. <a href="/">Back</a>');
      }
      await placements.insertOne({
        student_id: studentObjectId,
        company_id: companyObjectId,
        package_lpa: Number(req.body.package_lpa),
        placed_on: new Date()
      });
      await applications.updateMany(
        { student_id: studentObjectId, status: 'Shortlisted' },
        { $set: { status: 'Selected' } }
      );
      res.redirect('/');
    } catch (e) {
      res.status(400).send('Placement not saved: ' + e.message + ' <a href="/">Back</a>');
    }
  });

  app.get('/api/reports', async (req, res) => {
    try {
      const [studentRows, companyRows, placementRows] = await Promise.all([
        students.find().toArray(),
        companies.find().toArray(),
        placements.find().toArray()
      ]);
      const placedStudentIds = new Set(placementRows.map(row => row.student_id.toHexString()));
      const byDepartment = new Map();
      for (const student of studentRows) {
        const row = byDepartment.get(student.department) || { department: student.department, total_students: 0, placed: 0 };
        row.total_students += 1;
        if (placedStudentIds.has(student._id.toHexString())) row.placed += 1;
        byDepartment.set(student.department, row);
      }
      const placementsByCompany = new Map();
      for (const placement of placementRows) {
        const key = placement.company_id.toHexString();
        const row = placementsByCompany.get(key) || { hires: 0, totalPackage: 0 };
        row.hires += 1;
        row.totalPackage += Number(placement.package_lpa);
        placementsByCompany.set(key, row);
      }
      const byCompany = companyRows.map(company => {
        const row = placementsByCompany.get(company._id.toHexString()) || { hires: 0, totalPackage: 0 };
        return {
          company_name: company.company_name,
          hires: row.hires,
          avg_package: row.hires ? Number((row.totalPackage / row.hires).toFixed(2)) : null
        };
      }).sort((a, b) => b.hires - a.hires);
      const packages = placementRows.map(row => Number(row.package_lpa));
      const summary = {
        total: studentRows.length,
        placement_percentage: studentRows.length
          ? Number((100 * placedStudentIds.size / studentRows.length).toFixed(2))
          : null,
        highest_package: packages.length ? Math.max(...packages) : null,
        average_package: packages.length
          ? Number((packages.reduce((sum, value) => sum + value, 0) / packages.length).toFixed(2))
          : null
      };
      res.json({ byDept: Array.from(byDepartment.values()), byCompany, summary });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Placement app running at http://localhost:${port}`));
}

start().catch(error => {
  console.error('Could not connect to MongoDB:', error.message);
  process.exitCode = 1;
});
