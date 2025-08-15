const express = require('express');
const fs = require('fs');
const path = require('path');
const bodyParser = require('body-parser');
const nodemailer = require('nodemailer');
const app = express();
const PORT = 3000;

// Serve static files from NSA root directory
app.use(express.static(path.join(__dirname, '..')));

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const DATA_FILE = path.join(__dirname, 'registrations.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Create uploads directory if it doesn't exist
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Allow CORS for local frontend
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Helper function to save base64 file
function saveBase64File(base64Data, fileName, fileType) {
  try {
    // Remove the data URL prefix (e.g., "data:image/png;base64,")
    const base64String = base64Data.split(',')[1];
    const buffer = Buffer.from(base64String, 'base64');
    
    // Generate unique filename
    const timestamp = Date.now();
    const extension = fileName.split('.').pop();
    const uniqueFileName = `${timestamp}_${fileName.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
    const filePath = path.join(UPLOADS_DIR, uniqueFileName);
    
    fs.writeFileSync(filePath, buffer);
    return `/uploads/${uniqueFileName}`;
  } catch (error) {
    console.error('Error saving file:', error);
    return null;
  }
}

// POST /register - save registration
app.post('/register', (req, res) => {
  const { name, email, phone, category, personalEmail, memberType, enrolledDate, membershipFee, paymentProof } = req.body;
  if (!name || !email || !phone || !category) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  let registrations = [];
  if (fs.existsSync(DATA_FILE)) {
    const fileContent = fs.readFileSync(DATA_FILE, 'utf8');
    if (fileContent.trim()) {
      try {
        registrations = JSON.parse(fileContent);
      } catch (error) {
        console.error('Error parsing registrations.json:', error);
        registrations = [];
      }
    }
  }
  
  // Create registration object
  const registration = { 
    name, 
    email, 
    phone, 
    category,
    memberType: memberType || 'passive', // Default to passive if not specified
    registrationDate: new Date().toISOString()
  };
  
  // Add personal email if provided (for current MSU students/faculty)
  if (personalEmail && personalEmail.trim() !== '') {
    registration.personalEmail = personalEmail;
  }
  
  // Add enrolled date if provided
  if (enrolledDate && enrolledDate.trim() !== '') {
    registration.enrolledDate = enrolledDate;
  }
  
  // Add membership fee if provided (for active members)
  if (membershipFee && membershipFee > 0) {
    registration.membershipFee = membershipFee;
  }
  
  // Handle file upload
  if (paymentProof && paymentProof.name && paymentProof.data) {
    const filePath = saveBase64File(paymentProof.data, paymentProof.name, paymentProof.type);
    if (filePath) {
      registration.paymentProof = {
        name: paymentProof.name,
        type: paymentProof.type,
        size: paymentProof.size,
        filePath: filePath,
        uploadedDate: new Date().toISOString()
      };
    }
  }
  
  registrations.push(registration);
  fs.writeFileSync(DATA_FILE, JSON.stringify(registrations, null, 2));
  
  console.log('New registration:', registration);
  res.json({ success: true });
});

// GET /registrations - get all registrations
app.get('/registrations', (req, res) => {
  let registrations = [];
  if (fs.existsSync(DATA_FILE)) {
    const fileContent = fs.readFileSync(DATA_FILE, 'utf8');
    if (fileContent.trim()) {
      try {
        registrations = JSON.parse(fileContent);
      } catch (error) {
        console.error('Error parsing registrations.json:', error);
        registrations = [];
      }
    }
  }
  res.json(registrations);
});

// POST /send-verification-code - send verification code to email
app.post('/send-verification-code', async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  // Generate a 6-digit verification code
  const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();

  // Create a Nodemailer transporter using your email service details
  // IMPORTANT: Replace with your actual email service credentials
  const transporter = nodemailer.createTransporter({
    service: 'gmail', // e.g., 'gmail', 'outlook', or a custom SMTP server
    auth: {
      user: 'your_email@example.com', // Your email address
      pass: 'your_email_password'   // Your email password or app-specific password
    }
  });

  const mailOptions = {
    from: 'your_email@example.com', // Sender address
    to: email,                       // Recipient address
    subject: 'Your Verification Code',
    html: `<p>Your verification code is: <b>${verificationCode}</b></p>`
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`Verification code sent to ${email}: ${verificationCode}`);
    res.json({ success: true, message: 'Verification code sent successfully!' });
  } catch (error) {
    console.error('Error sending verification email:', error);
    res.status(500).json({ success: false, error: 'Failed to send verification code.' });
  }
});

// POST /update-status - update registration status
app.post('/update-status', (req, res) => {
  const { index, status } = req.body;
  
  if (typeof index !== 'number' || !['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid index or status' });
  }
  
  let registrations = [];
  if (fs.existsSync(DATA_FILE)) {
    const fileContent = fs.readFileSync(DATA_FILE, 'utf8');
    if (fileContent.trim()) {
      try {
        registrations = JSON.parse(fileContent);
      } catch (error) {
        console.error('Error parsing registrations.json:', error);
        registrations = [];
      }
    }
  }
  
  if (index >= 0 && index < registrations.length) {
    registrations[index].status = status;
    registrations[index].statusUpdatedDate = new Date().toISOString();
    
    fs.writeFileSync(DATA_FILE, JSON.stringify(registrations, null, 2));
    console.log(`Registration ${index} status updated to: ${status}`);
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Registration not found' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
