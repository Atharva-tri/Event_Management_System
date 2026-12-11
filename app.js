require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const eventRoutes = require('./routes/eventRoutes');
const builderRoutes = require('./routes/builderRoutes');
const formBuilderRoutes = require('./routes/formBuilderRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const publicRoutes = require('./routes/publicRoutes');
const discoveryRoutes = require('./routes/discoveryRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { getPublicEventCards } = require('./utils/publicEventDiscovery');

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is not defined in environment variables');
}

// View engine & static files
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'view'));
app.use(express.static(path.join(__dirname, 'Public')));
app.use('/vendor/chartjs', express.static(path.join(__dirname, 'node_modules', 'chart.js', 'dist')));

// Body parsers
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Trust proxy in production for secure cookies behind Render/Railway/etc.
if (isProduction) {
  app.set('trust proxy', 1);
}

// Session middleware backed by MongoDB
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: process.env.MONGO_URI,
      collectionName: 'sessions',
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    },
  })
);

// Shared template locals & one-time flash messages
app.use((req, res, next) => {
  res.locals.currentOrg = req.session.org || null;
  res.locals.currentPath = req.path;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

// Routes
app.get('/', async (_req, res, next) => {
  try {
    // Include all published upcoming events. The card badge communicates whether
    // registration is open, upcoming, sold out, or closed.
    const events = await getPublicEventCards({ includePast: true });
    return res.render('index', { featuredEvents: events.slice(0, 6) });
  } catch (err) {
    return next(err);
  }
});

app.use('/discover', discoveryRoutes);
app.use('/', authRoutes);
app.use('/dashboard', dashboardRoutes);
app.use('/events', eventRoutes);
app.use('/events', builderRoutes);
app.use('/events', formBuilderRoutes);
app.use('/events', ticketRoutes);
app.use('/event', publicRoutes);
app.use('/admin', adminRoutes);

app.get('/health', (_req, res) => {
  const readyState = mongoose.connection.readyState;
  res.status(readyState === 1 ? 200 : 503).json({
    status: readyState === 1 ? 'ok' : 'degraded',
    mongodb: readyState === 1 ? 'connected' : 'disconnected',
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).render('public/error', {
    pageTitle: 'Page not found', statusCode: 404,
    message: 'The page you requested could not be found.',
  });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.status || 500;
  if (res.headersSent) return;
  res.status(status).render('public/error', {
    pageTitle: status >= 500 ? 'Something went wrong' : 'Request could not be completed',
    statusCode: status,
    message: status >= 500 ? 'Please try again in a moment.' : err.message,
  });
});

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
