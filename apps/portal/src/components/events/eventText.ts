/**
 * The event page's own words in English and French. The event's content (title, description, speakers) is shown
 * as the admin wrote it; only the page around it changes language. The choice is the portal's cpa_locale cookie.
 */
export type Lang = 'en' | 'fr';

export const EVENT_TEXT = {
  en: {
    liveEvent: 'Live event', free: 'Free', online: 'Online', liveNow: 'Live now', ended: 'This event has ended', cancelled: 'This event was cancelled',
    minutes: (n: number) => `${n} minutes`, onAnyDevice: 'on your phone or computer', yourTime: 'Your time', camTime: 'Cameroon (WAT)',
    days: 'days', hours: 'hours', min: 'min', sec: 'sec',
    comingFrom: (n: number, where: string) => `${n} people registered from ${where}`,
    and: 'and',
    saveSeat: 'Save your free place', placesLeft: (l: number, c: number) => `${l} of ${c} places left`, room: 'Room',
    roomFull: 'The room is full. Register to watch the live stream on this page.', full: 'This event is full',
    first: 'First name', last: 'Last name', email: 'Email', phone: 'WhatsApp number', phoneHint: 'For the reminder', country: 'Country', password: 'Choose a password', passwordHint: 'At least 8 characters',
    terms: ['I agree to the ', 'Terms', ' and the ', 'Privacy Policy'],
    register: 'Register free', registerStream: 'Register to watch the stream', registering: 'Registering…',
    alsoAccount: 'This also makes your free CareerPath account.', haveAccount: 'Already have an account?', signIn: 'Sign in',
    codeTitle: 'Check your email', codeSent: (e: string) => `We sent a 6-digit code to ${e}. Type it here to finish.`, code: 'Code', confirm: 'Confirm and register', resend: 'Send a new code', resendIn: (s: number) => `New code in ${s}s`, changeEmail: 'Use another email',
    existingTitle: 'You already have an account', existingText: 'Type your password to register with that account.', yourPassword: 'Your password', signInRegister: 'Sign in and register', otherWay: 'Forgot it, or sign in another way',
    oneTap: (name: string) => `Signed in as ${name}.`,
    youreIn: 'You’re registered', seeYou: (name: string, day: string) => `See you on ${day}${name ? `, ${name}` : ''}.`, reminders: 'We’ve emailed your place, and we’ll remind you the day before and 15 minutes before.',
    yourPlace: 'Your place', joinFromHere: 'Join from this page; it opens 15 minutes early.', onStream: 'You’ll watch the live stream on this page. If a place in the room frees up, it’s yours.',
    placeSaved: 'Place saved in the room', streamSaved: 'Registered for the live stream', accountReady: 'Your CareerPath account is ready',
    addCalendar: 'Add to my calendar', invite: 'Invite friends on WhatsApp', inviteText: (title: string, day: string, url: string) => `I’m going to “${title}” on ${day}. It’s free, join me: ${url}`,
    join: 'Join now', joinWatch: 'Watch now', joinOpens: (t: string) => `Join opens at ${t}`, giveUp: 'Give up my place', unregister: 'Unregister',
    hosting: 'You’re running this event', openRoom: 'Open the room',
    about: 'About this event', programme: 'Programme', youGet: 'What you’ll get', speakers: 'Speakers', host: 'Host', goodToKnow: 'Good to know',
    faq: [
      ['Is it free?', 'Yes. Registering also gives you a free CareerPath account.'],
      ['Do I need a camera?', 'No. You watch and listen, and ask questions in the Q&A. It works on a phone and on slow data.'],
      ['What if the places fill up?', 'You can still register and watch the live stream on this page, with the same Q&A and polls.'],
    ] as [string, string][],
    faqNoStream: [
      ['Is it free?', 'Yes. Registering also gives you a free CareerPath account.'],
      ['Do I need a camera?', 'No. You watch and listen, and ask questions in the Q&A. It works on a phone and on slow data.'],
    ] as [string, string][],
    errors: { names: 'Write your first and last name.', email: 'Write a valid email address.', phone: 'Write your WhatsApp number.', country: 'Pick your country.', password: 'Your password needs at least 8 characters.', terms: 'Please agree to the Terms and the Privacy Policy.', code: 'Type the 6-digit code from the email.', generic: 'Something went wrong. Try again.' },
  },
  fr: {
    liveEvent: 'Événement en direct', free: 'Gratuit', online: 'En ligne', liveNow: 'En direct', ended: 'Cet événement est terminé', cancelled: 'Cet événement a été annulé',
    minutes: (n: number) => `${n} minutes`, onAnyDevice: 'sur votre téléphone ou ordinateur', yourTime: 'Votre heure', camTime: 'Cameroun (WAT)',
    days: 'jours', hours: 'heures', min: 'min', sec: 's',
    comingFrom: (n: number, where: string) => `${n} personnes inscrites · ${where}`,
    and: 'et',
    saveSeat: 'Réservez votre place gratuite', placesLeft: (l: number, c: number) => `${l} places restantes sur ${c}`, room: 'Salle',
    roomFull: 'La salle est pleine. Inscrivez-vous pour suivre le direct sur cette page.', full: 'Cet événement est complet',
    first: 'Prénom', last: 'Nom', email: 'E-mail', phone: 'Numéro WhatsApp', phoneHint: 'Pour le rappel', country: 'Pays', password: 'Choisissez un mot de passe', passwordHint: '8 caractères minimum',
    terms: ['J’accepte les ', 'Conditions', ' et la ', 'Politique de confidentialité'],
    register: 'S’inscrire gratuitement', registerStream: 'S’inscrire pour suivre le direct', registering: 'Inscription…',
    alsoAccount: 'Cela crée aussi votre compte CareerPath gratuit.', haveAccount: 'Vous avez déjà un compte ?', signIn: 'Se connecter',
    codeTitle: 'Vérifiez votre e-mail', codeSent: (e: string) => `Nous avons envoyé un code à 6 chiffres à ${e}. Saisissez-le ici pour terminer.`, code: 'Code', confirm: 'Confirmer et s’inscrire', resend: 'Envoyer un nouveau code', resendIn: (s: number) => `Nouveau code dans ${s} s`, changeEmail: 'Utiliser un autre e-mail',
    existingTitle: 'Vous avez déjà un compte', existingText: 'Saisissez votre mot de passe pour vous inscrire avec ce compte.', yourPassword: 'Votre mot de passe', signInRegister: 'Se connecter et s’inscrire', otherWay: 'Mot de passe oublié, ou autre moyen de connexion',
    oneTap: (name: string) => `Connecté en tant que ${name}.`,
    youreIn: 'Vous êtes inscrit', seeYou: (name: string, day: string) => `À ${day}${name ? `, ${name}` : ''} !`, reminders: 'Votre place vous a été envoyée par e-mail. Nous vous le rappellerons la veille et 15 minutes avant.',
    yourPlace: 'Votre place', joinFromHere: 'Rejoignez depuis cette page ; elle ouvre 15 minutes avant.', onStream: 'Vous suivrez le direct sur cette page. Si une place se libère dans la salle, elle est pour vous.',
    placeSaved: 'Place réservée dans la salle', streamSaved: 'Inscrit pour le direct', accountReady: 'Votre compte CareerPath est prêt',
    addCalendar: 'Ajouter à mon agenda', invite: 'Inviter des amis sur WhatsApp', inviteText: (title: string, day: string, url: string) => `Je participe à « ${title} » le ${day}. C’est gratuit, rejoins-moi : ${url}`,
    join: 'Rejoindre', joinWatch: 'Regarder', joinOpens: (t: string) => `Ouverture à ${t}`, giveUp: 'Libérer ma place', unregister: 'Se désinscrire',
    hosting: 'Vous animez cet événement', openRoom: 'Ouvrir la salle',
    about: 'À propos', programme: 'Programme', youGet: 'Ce que vous y gagnez', speakers: 'Intervenants', host: 'Hôte', goodToKnow: 'Bon à savoir',
    faq: [
      ['Est-ce gratuit ?', 'Oui. L’inscription vous donne aussi un compte CareerPath gratuit.'],
      ['Faut-il une caméra ?', 'Non. Vous regardez, écoutez et posez vos questions dans le Q&R. Cela fonctionne sur téléphone, même avec peu de données.'],
      ['Et si les places sont prises ?', 'Vous pouvez quand même vous inscrire et suivre le direct sur cette page, avec le même Q&R et les mêmes sondages.'],
    ] as [string, string][],
    faqNoStream: [
      ['Est-ce gratuit ?', 'Oui. L’inscription vous donne aussi un compte CareerPath gratuit.'],
      ['Faut-il une caméra ?', 'Non. Vous regardez, écoutez et posez vos questions dans le Q&R. Cela fonctionne sur téléphone, même avec peu de données.'],
    ] as [string, string][],
    errors: { names: 'Indiquez votre prénom et votre nom.', email: 'Indiquez une adresse e-mail valide.', phone: 'Indiquez votre numéro WhatsApp.', country: 'Choisissez votre pays.', password: 'Votre mot de passe doit contenir au moins 8 caractères.', terms: 'Veuillez accepter les Conditions et la Politique de confidentialité.', code: 'Saisissez le code à 6 chiffres reçu par e-mail.', generic: 'Une erreur est survenue. Réessayez.' },
  },
};

export type EventText = (typeof EVENT_TEXT)['en'];

/** "Cameroon, Kenya and Nigeria" */
export const listOf = (items: string[], and: string) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}`;
