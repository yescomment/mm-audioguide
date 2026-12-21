const twilio = require('twilio');

const GUIDE_SECONDS = 3600;
const FORWARDED_EXTENSION_SECONDS = 4 * GUIDE_SECONDS;
const MAX_WELCOMES = 20; // ~6 minutes at 16.5 seconds plus a 2-second wait

const validExtensions = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '23',
  '24',
  '25',
  '26',
  '27',
  '28',
  '29',
  '30',
  '31',
  '32',
  '33',
  '34',
  '35',
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '62',
  '63',
  '64',
  '65',
  '66',
  '67',
  '68',
  '69',
  '70',
  '71',
  '72',
  '73',
  '74',
  '75',
  '76',
  '77',
  '78',
  '79',
  '80',
  '81',
  '82',
  '83',
  '84',
  '85',
  '86',
  '87',
  '88',
  '89',
  '90',
  '91',
  '92',
  '93',
  '94',
  '95',
  '96',
  '97',
  '98',
  '99',
  '100',
  '101',
  '102',
  '103',
  '104',
  '105',
  '106',
  '107',
  '108',
  '109',
  '110',
  '111',
  '112',
  '113',
  '114',
  '115',
  '116',
  '117',
  '118',
  '119',
  '120',
  '121',
  '122',
  '123',
  '124',
  '125',
  '126',
  '127',
  '128',
  '129',
  '130',
  '131',
  '132',
  '133',
  '134',
  '135',
  '136',
  '137',
  '138',
  '139',
  '140',
  '141',
  '142',
  '143',
  '144',
  '145',
  '146',
  '147',
  '148',
  '149',
  '150',
  '151',
  '152',
  '153',
  '154',
  '155',
  '156',
  '157',
  '158',
  '159',
  '160',
]

module.exports = async (req, res) => {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token } = process.env;
  if (!sid || !token) return res.status(500).end();

  const url = `https://${req.headers.host}${req.url}`;
  const signature = req.headers['x-twilio-signature'];
  if (req.method !== 'POST' || !signature || req.body?.AccountSid !== sid ||
      !twilio.validateRequest(token, signature, url, req.body)) {
    return res.status(403).end();
  }

  res.setHeader('Content-Type', 'text/xml');
  const response = new twilio.twiml.VoiceResponse();
  const query = new URL(url).searchParams;
  const { Digits: digits, CallSid } = req.body;

  const forwardedExtension = digits === '777';

  // The first Gather callback (input or timeout) runs after Twilio answers.
  // TimeLimit is total call duration, including time already spent in the menu.
  if (forwardedExtension || query.has('first') || query.has('afterDial')) {
    try {
      await twilio(sid, token, { timeout: 5000 }).calls(CallSid).update({
        timeLimit: forwardedExtension ? FORWARDED_EXTENSION_SECONDS : GUIDE_SECONDS,
      });
    } catch (error) {
      // Includes returning from 777 after the original hour has elapsed.
      console.error('Cannot apply Twilio call limit', error.code);
      response.hangup();
      return res.send(response.toString());
    }
  }

  if (forwardedExtension) {
    response.say('Connecting you to human: Jacob Ford');
    response.dial({ action: '/api/main?afterDial=1' }, '267-421-9885');
  } else if (digits || query.has('afterDial')) {
    if (query.has('afterDial')) {
      response.say('Human contact terminated');
    } else if (validExtensions.includes(digits)) {
      response.play(`https://audioguide.mmm.museum/2024/${digits}.mp3`);
    } else {
      response.say('There is no audio for that reference number. Please try another.');
    }
    response.redirect('/api/main?welcomes=0');
  } else {
    const welcomes = Number(query.get('welcomes'));
    if (welcomes >= MAX_WELCOMES) {
      response.hangup();
    } else {
      const first = query.has('welcomes') ? '' : '&first=1';
      const next = `/api/main?welcomes=${welcomes + 1}${first}`;
      response.gather({
        input: 'speech dtmf', timeout: 2, numDigits: 3, action: next,
      }).play('https://audioguide.mmm.museum/prompts/welcome.mp3');
      response.redirect(next);
    }
  }

  return res.send(response.toString());
};
