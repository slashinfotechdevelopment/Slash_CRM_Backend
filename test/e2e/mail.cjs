const outbox = [];

const transientFailures = new Set();

function clearMail() {
  outbox.length = 0;
  transientFailures.clear();
}

function mailFor(to) {
  return outbox.filter((message) => message.to === to);
}

async function waitForMail(to, timeout = 10000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const messages = mailFor(to);
    if (messages.length) return messages;
    if (Date.now() >= deadline) throw new Error('The isolated mail fixture did not receive a delivery.');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

jest.mock('nodemailer', () => ({
  createTransport: () => ({
    verify: async () => true,
    sendMail: async (message) => {
      if (transientFailures.delete(message.to)) throw new Error('Isolated temporary SMTP failure.');
      outbox.push(message);
      return { accepted: [message.to] };
    },
  }),
}));

module.exports = { clearMail, mailFor, waitForMail, failNextMail: to => transientFailures.add(to) };
