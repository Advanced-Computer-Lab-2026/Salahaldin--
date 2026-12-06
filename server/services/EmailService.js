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

// Shared by the emails below. Like sendOtpEmail it never throws: a failed email is logged and the
// action that triggered it (e.g. adding an advisor) still succeeds. Returns whether the email was sent.
async function sendEmail(to, subject, text, label) {
    if (!ActiveService) {
        console.log(`Email service is not active. Skipping ${label} email to ${to}.`);
        return false;
    }
    try {
        await transporter.sendMail({ from: config.gmailUser, to, subject, text });
        return true;
    } catch (error) {
        console.error(`Failed to send ${label} email to ${to}:`, error);
        return false;
    }
}

// req 13 — sent when a Coordinator adds an advisor to the advising system (req 11).
async function sendAdvisorAddedEmail(to, fullName) {
    await sendEmail(
        to,
        'You were added to the USMS advising system',
        `Dear ${fullName},\n\nYou have been added to the University Schedule Management System as an advisor. ` +
            'You can now sign in with your GUC email to see and manage advising students.',
        'advisor-added'
    );
}

// req 13 — sent when a Coordinator removes an advisor from the advising system (req 12).
async function sendAdvisorRemovedEmail(to, fullName) {
    await sendEmail(
        to,
        'You were removed from the USMS advising system',
        `Dear ${fullName},\n\nYou have been removed from the advising system of the University Schedule Management System. ` +
            'Your previous actions remain in the schedule activity history.',
        'advisor-removed'
    );
}

// Sprint 3: appointment booking, decisions, changes and reminders. Email failure never blocks an appointment action.
function sendAppointmentEmail(to, subject, text) {
    return sendEmail(to, subject, text, 'office-hour appointment');
}

// req 118 — sent after a student's second consecutive semester on probation. Returns whether it was sent.
function sendProbationWarningEmail(to, fullName) {
    return sendEmail(
        to,
        'Academic probation warning',
        `Dear ${fullName},\n\nYou have remained on academic probation for two consecutive semesters. ` +
            'If you do not leave probation in the following semester, you may be exposed to termination from the university.',
        'probation-warning'
    );
}

module.exports = {
    sendOtpEmail,
    sendAdvisorAddedEmail,
    sendAdvisorRemovedEmail,
    sendAppointmentEmail,
    sendProbationWarningEmail
};
