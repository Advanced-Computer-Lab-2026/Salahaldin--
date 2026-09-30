/**
 * services/OtpService.js
 *
 * Generates a plaintext 6-digit numeric OTP with an expiry (team decision:
 * no hashing). Used by AuthController's password-reset flow.
 *
 * Deliverable: export a function that returns the 6-digit code and its
 * expiry time. AuthController stores both on the User as-is (HANDOVER
 * Decision 4). No expiry length is specified anywhere yet; record the one
 * chosen here.
 */

// TODO: implement the functions this service needs to export.
function generateOtp() 
{
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date();
    expiry.setMinutes(expiry.getMinutes() + 10); // OTP expires in 10 minutes
    return { code: otp, expiresAt: expiry };
}
function checkOtp(inputOtp, storedOtp) 
{
    const now = new Date();
    if (!storedOtp) return false;
    if (now > storedOtp.expiresAt) return false;
    return inputOtp === storedOtp.code;
}
module.exports = { generateOtp, checkOtp };
