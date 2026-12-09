/**
 * Sends the address-confirmation message.
 * Without SMTP, development and tests print the link. Production refuses to send.
 */
import nodemailer from 'nodemailer';

const textFor = (url) =>
  `Open this link to confirm your email address and finish creating your Treklin account:\n\n${url}\n\nThe link works for 24 hours. If you did not create an account, you can ignore this email.\n`;

export const createMailer = (config) => {
  if (!config.smtp) {
    return {
      async sendConfirmation({ to, url }) {
        if (config.env === 'production') {
          throw new Error('Email is not configured');
        }
        console.info(`Confirmation link for ${to}: ${url}`);
      },
    };
  }

  const { host, port, user, password, from } = config.smtp;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user ? { user, pass: password } : undefined,
  });

  return {
    async sendConfirmation({ to, url }) {
      await transport.sendMail({
        from,
        to,
        subject: 'Confirm your Treklin account',
        text: textFor(url),
      });
    },
  };
};
