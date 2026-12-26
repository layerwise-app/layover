/**
 * Everything a new owner changes lives in this file: the name, the owner's
 * email address, topics, colors, fonts, limits, and which parts are on.
 */

export type TopicMark = 'circle' | 'diamond' | 'square' | 'bar';

export type Topic = {
  /** Used in addresses and in Markdown files. Don't change it after publishing. */
  id: string;
  name: string;
  /** One line under the name on the topic's own branch of the map. */
  note: string;
  /** The shape of this topic's stops on the map. */
  mark: TopicMark;
};

export const config = {
  name: 'Layover',
  tagline: 'Written in 11 minutes, at the end of the line.',
  description:
    'Short pieces from the driver’s seat of a city bus, written during the 11-minute layover at the end of the line.',

  /** The address search engines should index, like `https://example.com`. */
  url: '',

  /**
   * The one person who can write here. Only this address can make an account,
   * and only after confirming it by email.
   */
  owner: 'owner@example.com',

  writer: {
    name: 'Denise Kowalczyk',
    firstName: 'Denise',
    city: 'Pittsburgh',
    about:
      'Denise Kowalczyk drives a bus in Pittsburgh. She has driven the same route for 19 years. At the far end there is a loop, a locust tree, and an 11-minute layover, and that is when she writes.'
  },

  /** Every date and time on the site is shown in this time zone. */
  timeZone: 'America/New_York',

  /** The 4 branches of the line. */
  topics: [
    {
      id: 'regulars',
      name: 'The regulars',
      note: 'People who ride, and where they sit.',
      mark: 'circle'
    },
    {
      id: 'weather',
      name: 'Weather',
      note: 'Snow, fog, rain, and 103 degrees.',
      mark: 'diamond'
    },
    {
      id: 'left',
      name: 'Left behind',
      note: 'Things found on the seats, and who came back.',
      mark: 'square'
    },
    {
      id: 'wheel',
      name: 'Behind the wheel',
      note: 'The job, the bridge, and the 11 minutes.',
      mark: 'bar'
    }
  ] satisfies Topic[] as Topic[],

  /** The writing clock in the writer's room, in minutes. */
  layoverMinutes: 11,

  /** How reading times are measured. */
  reading: { wordsPerMinute: 230, secondsPerPhoto: 8 },

  /**
   * Show the sample pieces until the owner publishes the first real one.
   * Set to `false` to hide them right away.
   */
  showSamples: true,

  /** Turn whole parts of the site on or off. */
  parts: {
    ride: true,
    replay: true,
    letters: true,
    readers: true,
    search: true,
    draftLinks: true
  },

  colors: {
    /** Day service. */
    day: {
      paper: '#ffffff',
      ink: '#0c0f0d',
      quiet: '#4c5750',
      rule: '#0c0f0d',
      hairline: '#c9d1cc',
      wash: '#eaf0ec',
      line: '#ff5a00',
      onLine: '#0c0f0d',
      frame: '#0b3b2c',
      onFrame: '#ffffff',
      frameQuiet: '#b5cdc2',
      stop: '#ffffff',
      stopRing: '#0c0f0d',
      alert: '#b3190b'
    },
    /** Night service: a dark road seen from a lit bus. */
    night: {
      paper: '#0a1713',
      ink: '#eaf1ec',
      quiet: '#a2b8ad',
      rule: '#6f8a7d',
      hairline: '#274238',
      wash: '#11251e',
      line: '#ff6b1a',
      onLine: '#0c0f0d',
      frame: '#030a08',
      onFrame: '#eaf1ec',
      frameQuiet: '#9cb3a8',
      stop: '#ffdc8f',
      stopRing: '#0a1713',
      alert: '#ff9a85'
    }
  },

  /** Font families. The files are imported in `src/styles/design-system.css`. */
  fonts: {
    display: "'Special Gothic Variable', 'Arial Narrow', Arial, sans-serif",
    text: "'Literata Variable', Georgia, 'Times New Roman', serif"
  },

  limits: {
    /** All email the site sends in 1 day, counted in the database. */
    emailsPerDay: 50,
    /** Part of that total kept back for the owner's own sign-in emails. */
    emailsKeptForOwner: 10,
    /** Letters arriving within this many minutes are announced in 1 email. */
    letterBatchMinutes: 60,
    lettersPerHour: 3,
    signUpsPerHour: 5,
    signUpsPerAddressPerDay: 3,
    notesPerHour: 10,
    signInTriesPer15Minutes: 10,
    ownerCodesPerHour: 5,
    confirmHours: 48,
    letterMax: 5000,
    photoMegabytes: 10,
    bodyMax: 200_000,
    versionsPerPiece: 200,
    /** Seconds of writing kept in 1 saved version. */
    versionSeconds: 20,
    importFiles: 500,
    importMegabytes: 200
  }
};

export type ColorSet = typeof config.colors.day;

export const topicById = (id: string | null | undefined): Topic =>
  config.topics.find((topic) => topic.id === id) ?? config.topics[0]!;
