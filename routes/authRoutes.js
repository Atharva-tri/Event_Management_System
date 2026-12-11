const fs = require('fs');
const path = require('path');
const express = require('express');
const Organization = require('../model/Organization');
const upload = require('../config/upload');
const { uploadImage, deleteCloudinaryImage } = require('../config/cloudinary');
const {
  setFlash,
  redirectIfAuthenticated,
} = require('../middleware/authMiddleware');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

/**
 * Remove an uploaded file if validation or persistence fails.
 */
function cleanupUploadedFile(file) {
  if (file?.secure_url) {
    deleteCloudinaryImage(file.secure_url).catch((err) => console.error('Cloudinary organization logo cleanup failed:', err.message));
    return;
  }
  if (!file || !file.filename) return;
  const fullPath = path.join(__dirname, '..', 'Public', 'uploads', file.filename);
  fs.unlink(fullPath, () => {});
}

/**
 * Run Multer single-file middleware and return upload error cleanly instead of crashing.
 */
function handleLogoUpload(req, res, next) {
  upload.single('logo')(req, res, (err) => {
    if (err) {
      req.uploadError = err.message || 'Failed to upload logo.';
    }
    next();
  });
}

function establishOrgSession(req, org) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenErr) => {
      if (regenErr) return reject(regenErr);

      req.session.orgId = org._id.toString();
      req.session.org = {
        id: org._id.toString(),
        name: org.name,
        email: org.email,
        logo: org.logo,
      };

      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        resolve();
      });
    });
  });
}

function validateSignupInput(body) {
  const errors = [];
  const name = (body.name || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const phone = (body.phone || '').trim();
  const password = body.password || '';
  const confirmPassword = body.confirmPassword || '';
  const description = (body.description || '').trim();

  if (name.length < 2 || name.length > 120) {
    errors.push('Organization name must be between 2 and 120 characters.');
  }
  if (!EMAIL_REGEX.test(email)) {
    errors.push('Please enter a valid email address.');
  }
  if (!PHONE_REGEX.test(phone)) {
    errors.push('Please enter a valid phone number (7–20 digits/characters).');
  }
  if (password.length < 6) {
    errors.push('Password must be at least 6 characters long.');
  }
  if (password !== confirmPassword) {
    errors.push('Passwords do not match.');
  }
  if (description.length > 1000) {
    errors.push('Description cannot exceed 1000 characters.');
  }

  return {
    errors,
    clean: { name, email, phone, password, description },
  };
}

// GET /signup
router.get('/signup', redirectIfAuthenticated, (_req, res) => {
  res.render('auth/signup', {
    pageTitle: 'Organization Sign Up',
    errors: [],
    oldInput: {},
  });
});

// POST /signup
router.post('/signup', redirectIfAuthenticated, handleLogoUpload, async (req, res, next) => {
  let organizationCreated = false;
  try {
    const { errors, clean } = validateSignupInput(req.body);
    if (req.uploadError) {
      errors.unshift(req.uploadError);
    }

    const oldInput = {
      name: clean.name,
      email: clean.email,
      phone: clean.phone,
      description: clean.description,
    };

    if (errors.length > 0) {
      cleanupUploadedFile(req.file);
      return res.status(400).render('auth/signup', {
        pageTitle: 'Organization Sign Up',
        errors,
        oldInput,
      });
    }

    const existingOrg = await Organization.findOne({ email: clean.email });
    if (existingOrg) {
      cleanupUploadedFile(req.file);
      return res.status(409).render('auth/signup', {
        pageTitle: 'Organization Sign Up',
        errors: ['An organization with this email already exists.'],
        oldInput,
      });
    }

    let logoPath = '';
    if (req.file) {
      try {
        const uploadedLogo = await uploadImage(req.file, 'eventflow/organizations');
        logoPath = uploadedLogo.secure_url;
      } catch (uploadErr) {
        console.error('Organization logo upload failed:', uploadErr.message);
        return res.status(502).render('auth/signup', {
          pageTitle: 'Organization Sign Up',
          errors: ['We could not save the organization logo. Check Cloudinary settings and try again.'],
          oldInput,
        });
      }
    }

    const organization = await Organization.create({
      name: clean.name,
      email: clean.email,
      phone: clean.phone,
      password: clean.password,
      logo: logoPath,
      description: clean.description,
    });
    organizationCreated = true;

    await establishOrgSession(req, organization);
    setFlash(req, 'success', `Welcome, ${organization.name}! Your organization account is ready.`);
    return res.redirect('/dashboard');
  } catch (err) {
    if (!organizationCreated) cleanupUploadedFile(req.file);
    return next(err);
  }
});

// GET /login
router.get('/login', redirectIfAuthenticated, (_req, res) => {
  res.render('auth/login', {
    pageTitle: 'Organization Login',
    errors: [],
    oldInput: {},
  });
});

// POST /login
router.post('/login', redirectIfAuthenticated, async (req, res, next) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';
    const errors = [];

    if (!EMAIL_REGEX.test(email)) {
      errors.push('Please enter a valid email address.');
    }
    if (!password) {
      errors.push('Password is required.');
    }

    if (errors.length > 0) {
      return res.status(400).render('auth/login', {
        pageTitle: 'Organization Login',
        errors,
        oldInput: { email },
      });
    }

    const organization = await Organization.findOne({ email });
    if (!organization) {
      return res.status(401).render('auth/login', {
        pageTitle: 'Organization Login',
        errors: ['Invalid email or password.'],
        oldInput: { email },
      });
    }

    if (!organization.isActive) {
      return res.status(403).render('auth/login', {
        pageTitle: 'Organization Login',
        errors: ['This organization account has been deactivated. Please contact support.'],
        oldInput: { email },
      });
    }

    const isMatch = await organization.comparePassword(password);
    if (!isMatch) {
      return res.status(401).render('auth/login', {
        pageTitle: 'Organization Login',
        errors: ['Invalid email or password.'],
        oldInput: { email },
      });
    }

    await establishOrgSession(req, organization);
    setFlash(req, 'success', `Welcome back, ${organization.name}!`);
    return res.redirect('/dashboard');
  } catch (err) {
    return next(err);
  }
});

// POST /logout
router.post('/logout', (req, res, next) => {
  if (!req.session) {
    return res.redirect('/login');
  }
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('connect.sid');
    return res.redirect('/login');
  });
});

module.exports = router;
