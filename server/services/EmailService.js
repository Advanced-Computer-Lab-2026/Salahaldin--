/**
 * services/EmailService.js
 *
 * Nodemailer wrapper over Gmail SMTP (team decision). One function per email
 * this system sends: OTP, advisor added/removed (req 13), probation warning
 * (req 118), and the notification-triggered emails.
 *
 * Deliverable: create one Nodemailer transport from config.gmailUser /
 * config.gmailAppPassword and export one send function per email above. The
 * password-reset email carries the plaintext OTP from OtpService (req 2).
 */

// TODO: implement the functions this service needs to export.

const nodemailer = require('nodemailer');
const config = require('../config');

let ActiveService = false;
let transporter;
if (config.gmailUser && config.gmailAppPassword) {
  ActiveService = true;
    transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: config.gmailUser,
      pass: config.gmailAppPassword
    }
  });
}

async function sendOtpEmail(to, otp) 
{
    if (!ActiveService) {
        console.log(`Email service is not active. Skipping sending OTP email to ${to}.`);
        return;
    }
    try {
        await transporter.sendMail({
        from: config.gmailUser,
        to: to,
        subject: 'Your OTP Code',
        text: `Your OTP code is: ${otp}`
    });
    } catch (error) {
        console.error(`Failed to send OTP email to ${to}:`, error);
    }
}

module.exports = {
    sendOtpEmail
};
