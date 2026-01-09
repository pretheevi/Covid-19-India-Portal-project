const express = require('express');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
app.use(express.json());

const dbPath = path.join(__dirname, './covid19IndiaPortal.db');

let db = null;

const initializeDBAndServer = async () => {
  try {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });
    app.listen(3000, () => {
      console.log('Server Running at http://localhost:3000/');
    });
  } catch (e) {
    console.log(`DB Error: ${e.message}`);
    process.exit(1);
  }
};

initializeDBAndServer();

// Secret key for JWT
const jwtSecretKey = 'your_secret_key';

// Authentication Middleware
const authenticateToken = (request, response, next) => {
  let jwtToken;
  const authHeader = request.headers['authorization'];
  
  if (authHeader !== undefined) {
    jwtToken = authHeader.split(' ')[1];
  }
  
  if (jwtToken === undefined) {
    response.status(401);
    response.send('Invalid JWT Token');
  } else {
    jwt.verify(jwtToken, jwtSecretKey, async (error, payload) => {
      if (error) {
        response.status(401);
        response.send('Invalid JWT Token');
      } else {
        request.username = payload.username;
        next();
      }
    });
  }
};

// API 1: Login
app.post('/login/', async (request, response) => {
  const { username, password } = request.body;
  const selectUserQuery = `
    SELECT 
      * 
    FROM 
      user 
    WHERE 
      username = '${username}';`;
  
  const dbUser = await db.get(selectUserQuery);
  
  if (dbUser === undefined) {
    response.status(400);
    response.send('Invalid user');
  } else {
    if (password === dbUser.password) {
      const payload = { username: username };
      const jwtToken = jwt.sign(payload, jwtSecretKey);
      response.send({ jwtToken });
    } else {
      response.status(400);
      response.send('Invalid password');
    }
  }
});

// API 2: Get all states
app.get('/states/', authenticateToken, async (request, response) => {
  const getStatesQuery = `
    SELECT 
      state_id AS stateId,
      state_name AS stateName,
      population
    FROM 
      state;`;
  
  const statesArray = await db.all(getStatesQuery);
  response.send(statesArray);
});

// API 3: Get state by ID
app.get('/states/:stateId/', authenticateToken, async (request, response) => {
  const { stateId } = request.params;
  const getStateQuery = `
    SELECT 
      state_id AS stateId,
      state_name AS stateName,
      population
    FROM 
      state
    WHERE 
      state_id = ${stateId};`;
  
  const state = await db.get(getStateQuery);
  if (state) {
    response.send(state);
  } else {
    response.status(404).send('State not found');
  }
});

// API 4: Create district
app.post('/districts/', authenticateToken, async (request, response) => {
  const { districtName, stateId, cases, cured, active, deaths } = request.body;
  
  const addDistrictQuery = `
    INSERT INTO 
      district (district_name, state_id, cases, cured, active, deaths)
    VALUES 
      ('${districtName}', ${stateId}, ${cases}, ${cured}, ${active}, ${deaths});`;
  
  await db.run(addDistrictQuery);
  response.send('District Successfully Added');
});

// API 5: Get district by ID
app.get('/districts/:districtId/', authenticateToken, async (request, response) => {
  const { districtId } = request.params;
  const getDistrictQuery = `
    SELECT 
      district_id AS districtId,
      district_name AS districtName,
      state_id AS stateId,
      cases,
      cured,
      active,
      deaths
    FROM 
      district
    WHERE 
      district_id = ${districtId};`;
  
  const district = await db.get(getDistrictQuery);
  if (district) {
    response.send(district);
  } else {
    response.status(404).send('District not found');
  }
});

// API 6: Delete district
app.delete('/districts/:districtId/', authenticateToken, async (request, response) => {
  const { districtId } = request.params;
  
  // Check if district exists first
  const checkDistrictQuery = `SELECT * FROM district WHERE district_id = ${districtId};`;
  const district = await db.get(checkDistrictQuery);
  
  if (!district) {
    response.status(404).send('District not found');
    return;
  }
  
  const deleteDistrictQuery = `
    DELETE FROM 
      district
    WHERE 
      district_id = ${districtId};`;
  
  await db.run(deleteDistrictQuery);
  response.send('District Removed');
});

// API 7: Update district
app.put('/districts/:districtId/', authenticateToken, async (request, response) => {
  const { districtId } = request.params;
  const { districtName, stateId, cases, cured, active, deaths } = request.body;
  
  // Check if district exists first
  const checkDistrictQuery = `SELECT * FROM district WHERE district_id = ${districtId};`;
  const district = await db.get(checkDistrictQuery);
  
  if (!district) {
    response.status(404).send('District not found');
    return;
  }
  
  const updateDistrictQuery = `
    UPDATE 
      district
    SET 
      district_name = '${districtName}',
      state_id = ${stateId},
      cases = ${cases},
      cured = ${cured},
      active = ${active},
      deaths = ${deaths}
    WHERE 
      district_id = ${districtId};`;
  
  await db.run(updateDistrictQuery);
  response.send('District Details Updated');
});

// API 8: Get state statistics
app.get('/states/:stateId/stats/', authenticateToken, async (request, response) => {
  const { stateId } = request.params;
  
  // Check if state exists first
  const checkStateQuery = `SELECT * FROM state WHERE state_id = ${stateId};`;
  const state = await db.get(checkStateQuery);
  
  if (!state) {
    response.status(404).send('State not found');
    return;
  }
  
  const getStatsQuery = `
    SELECT 
      SUM(cases) AS totalCases,
      SUM(cured) AS totalCured,
      SUM(active) AS totalActive,
      SUM(deaths) AS totalDeaths
    FROM 
      district
    WHERE 
      state_id = ${stateId};`;
  
  const stats = await db.get(getStatsQuery);
  
  // If no districts exist for the state, return zeros
  response.send({
    totalCases: stats.totalCases || 0,
    totalCured: stats.totalCured || 0,
    totalActive: stats.totalActive || 0,
    totalDeaths: stats.totalDeaths || 0,
  });
});

module.exports = app;