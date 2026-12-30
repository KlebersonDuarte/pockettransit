import type { NoPlanReason, PlaceKind } from '../core/answers';
import type { Failure } from '../core/transitCore';
import type { Remark } from '../trip/journeys';

const en = {
  back: 'Back',
  close: 'Close',
  tryAgain: 'Try again',
  about: 'About the app and the data',
  mapLabel: 'Map of the city',
  opening: 'Opening the city',

  downloadTitle: (city: string) => city,
  downloadText:
    'Timetables, streets and map stay on this phone. After this, no internet is needed.',
  download: (size: string) => `Download ${size}`,
  downloadMobile: (size: string) => `Use mobile data for ${size}`,
  mobileWarning: 'You are on mobile data. On Wi-Fi it costs nothing.',
  resume: (size: string) => `Download the last ${size}`,
  downloading: (percent: number) => `${percent}% downloaded`,
  pause: 'Pause',
  checking: 'Checking what there is to download',
  newTimetable: 'New timetable',
  timetableEnded: 'Your timetable ended. There is a new one.',
  updateReady: 'Already downloaded. Touch to use it.',
  updated: 'Timetable updated.',
  downloadPrivacy: 'No account. Your location never leaves this phone.',

  whereTo: 'Where to?',
  whereFrom: 'Where do you leave from?',
  setHome: 'Where is home?',
  setWork: 'Where is work?',
  home: 'Home',
  work: 'Work',
  addHome: 'Add home',
  addWork: 'Add work',
  edit: 'Edit',
  done: 'Done',
  remove: (name: string) => `Remove ${name}`,
  tapStops: 'Touch a stop on the map to see its next buses.',
  tripTo: (to: string) => `to ${to}`,

  searchHint: 'Street and number, stop or place',
  clear: 'Clear',
  myLocation: 'My location',
  locating: 'Finding where you are',
  onMap: 'Choose on the map',
  nothingFound: (text: string) =>
    `Nothing found for “${text}”. Try the street, the neighbourhood or a known place.`,
  usePoint: 'Use this point',
  moveMap: 'Move the map until the mark is on the place.',
  near: (name: string) => `Near ${name}`,
  mapPoint: 'Point on the map',
  locationWhy:
    'Your location is used only to start the trip from where you are. It stays on this phone.',
  openSettings: 'Open settings',

  whichCity: 'Which city?',
  changeCity: 'Change city',
  cityNow: (name: string) => `City: ${name}. Change city`,
  otherCity: 'Choose another city',
  isOpen: (size: string) => `Open now, ${size}`,
  onPhone: (size: string) => `${size} on this phone`,
  notOnPhone: 'Not on this phone yet',
  listOffline:
    'Only the cities of this phone work without internet. The others did not appear.',
  waitDownload: 'Wait for the download in progress, or pause it.',
  cityReady: (name: string) => `${name} is on this phone.`,
  deleteCity: (name: string) => `Delete ${name}`,
  confirmDeleteCity: (name: string, size: string) =>
    `Delete ${name} and free ${size}? Its favorites are kept.`,
  cityDeleted: (name: string) => `${name} deleted.`,

  from: 'From',
  to: 'To',
  swap: 'Swap origin and destination',
  leaveNow: 'Leaving now',
  leaveAt: 'Leave at',
  arriveBy: 'Arrive by',
  leaveNowShort: 'Now',
  leavingOn: (day: string, time: string) => `Leaving ${day} at ${time}`,
  arrivingOn: (day: string, time: string) => `Arriving ${day} by ${time}`,
  hour: 'Hour',
  minute: 'Minute',
  showWays: 'Show the ways',
  calculating: 'Looking for the ways',
  today: 'today',
  tomorrow: 'tomorrow',
  yesterday: 'yesterday',
  weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],

  minutes: (count: number) => `${count} min`,
  hours: (hours: number, minutes: number) =>
    minutes ? `${hours} h ${minutes} min` : `${hours} h`,
  spokenMinutes: (count: number) =>
    count === 1 ? '1 minute' : `${count} minutes`,
  between: (start: string, end: string) => `${start} to ${end}`,
  then: (times: string) => `then ${times}`,
  transfers: (count: number) =>
    count === 0 ? 'direct' : count === 1 ? '1 transfer' : `${count} transfers`,
  walking: (distance: string) => `${distance} on foot`,
  wholeWalk: (time: string, distance: string) =>
    `On foot: ${time}, ${distance}`,
  moreWays: (count: number) =>
    count === 1 ? 'Show 1 more way' : `Show ${count} more ways`,
  remarks: {
    fastest: 'fastest',
    fewestTransfers: 'fewest transfers',
    leastWalking: 'least walking',
  } satisfies Record<Remark, string>,
  outsideWindow: 'There is nothing at this time. These are the nearest ones.',
  holidayAsSunday: (day: string) =>
    `${day} is a holiday, and the city did not publish its timetable. These are the Sunday times.`,
  holidayAsWeekday: (day: string) =>
    `${day} is a holiday, and these are weekday times. Buses may be missing.`,
  useWeekday: 'Use weekday times',
  useSunday: 'Use Sunday times',
  outsideTimetable: (day: string) =>
    `The timetable ends on ${day}. Later times may have changed.`,
  samePlace: 'The origin and the destination are the same place.',
  changeDestination: 'Change the destination',
  changeOrigin: 'Change the origin',
  changeTime: 'Choose another time',
  reasons: {
    originOutsideCity: 'The origin is outside the area of the buses.',
    destinationOutsideCity: 'The destination is outside the area of the buses.',
    noStopNearOrigin: 'There is no stop within 1 km of the origin.',
    noStopNearDestination: 'There is no stop within 1 km of the destination.',
    walkIsBetter: 'Going on foot is faster than any bus.',
    noService: 'There is no bus between these places in the next 24 hours.',
    cancelled: 'The search was interrupted.',
  } satisfies Record<NoPlanReason, string>,

  saveTrip: 'Save this trip',
  forgetTrip: 'Remove this trip from favorites',
  savePlace: 'Save this stop',
  forgetPlace: 'Remove this stop from favorites',
  favoritesFull: 'There are already 50 favorites. Remove one first.',
  walkTo: (place: string) => `Walk to ${place}`,
  destination: 'the destination',
  walkDetail: (time: string, distance: string) => `${time}, about ${distance}`,
  wait: (time: string) => `Wait ${time}`,
  towards: (place: string) => `towards ${place}`,
  getOff: 'Get off at',
  stopsBetween: (count: number) =>
    count === 1 ? '1 stop between' : `${count} stops between`,
  estimatedTimes:
    'Times marked with ~ are approximate, because the city publishes them that way.',
  aboutTime: (time: string) => `about ${time}`,
  leftAlready: 'This bus already left. Choose another time.',
  wrongClock: (difference: string, isAhead: boolean) =>
    `The clock of this phone is ${difference} ${
      isAhead ? 'ahead' : 'behind'
    }. Correct it, because these times depend on it.`,
  stopsAway: (count: number) =>
    count === 1 ? '1 stop before yours' : `${count} stops before yours`,
  yourStopNext: 'Your stop is the next one',
  atYourStop: 'At your stop',
  notLeftYet: 'Still at the first stop of the line',
  seenAgo: (seconds: number) =>
    seconds < 60 ? `${seconds} s ago` : `${Math.floor(seconds / 60)} min ago`,
  seeBus: 'See on the map',
  seeTrip: 'See the whole trip',
  liveNote:
    'Live positions come from the city. They do not change the calculated times.',

  alertMe: 'Tell me when to get off',
  replaceTrip: 'Switch to this trip',
  alertFrom: (time: string) =>
    `From ${time} on, the app can tell you when to get off.`,
  prepareTitle: 'Before you put the phone away',
  prepareLocation: 'Location, only during the trip. It stays on this phone.',
  prepareNotifications:
    'Notifications, to vibrate and ring with the screen off.',
  prepareAttention:
    'Stay attentive. GPS, timetables and detours can fail, and the alert is only a help.',
  begin: 'Start the trip',
  beginAnyway: 'Start anyway',
  tripIssues: {
    noLocation:
      'Without the location, the app cannot know when to tell you. Allow it to start.',
    approximate:
      'With the approximate location, the app follows only the timetable. Allow the precise one for a better alert.',
    locationOff:
      'The location of the phone is off. The app will follow only the timetable.',
    noNotifications:
      'Notifications are off. The phone will vibrate, but without sound or text.',
  },
  startingTrip: 'Starting the trip',
  tripStopped: 'The trip stopped',
  allowLocation: 'Allow the location to continue.',
  takeLine: (line: string, place: string) => `Take ${line} towards ${place}`,
  takeAt: (stop: string, time: string) => `${time}, at ${stop}`,
  stopsUntil: (count: number) =>
    count === 1 ? '1 stop left' : `${count} stops left`,
  getOffAt: (stop: string) => `Get off at ${stop}`,
  getOffNext: 'Get off at the next stop',
  stopIsNear: 'Your stop is close',
  checkOutside: (stop: string) => `${stop}. Without GPS: check outside.`,
  passedStop: 'You passed your stop',
  getOffSoon: 'Get off when you can',
  lastWalk: 'Last part of the trip',
  withoutGps: 'Without GPS. The app follows the timetable.',
  offPath: 'The bus left the path',
  offPathWhy: 'It can be a detour or another line.',
  nextStopIs: (stop: string) => `Next stop: ${stop}`,
  stillAway: (distance: string) => `${distance} away`,
  thenTake: (line: string, stop: string, time: string) =>
    `Then, at ${time}, take ${line} at ${stop}`,
  expectedArrival: (time: string) => `Expected arrival: ${time}`,
  endTrip: 'End trip',
  confirmEnd: 'End now? The app stops following the trip.',
  keepTrip: 'Continue',
  planAgain: 'Find another way from here',
  arrived: 'You arrived',
  tripRunning: 'Trip in progress',

  stop: 'Bus stop',
  goHere: 'Go to this stop',
  leaveHere: 'Leave from here',
  nextBuses: 'Next buses',
  noBuses: 'No bus leaves from this stop in the next 24 hours.',
  inMinutes: (count: number) => (count < 1 ? 'now' : `in ${count} min`),
  wheelchairYes: 'Accessible for wheelchairs',
  wheelchairNo: 'Not accessible for wheelchairs',

  aboutTitle: 'Where the data comes from',
  timetableSource: 'Timetables',
  mapSource: 'Map and places',
  sourceLine: (credit: string, license: string) => `${credit}, ${license}`,
  converted: (day: string) =>
    `Converted on ${day} to fit this phone. Times come from public data and can be wrong. This app does not belong to the city or to the bus companies.`,
  validUntil: (day: string) => `The timetable is valid until ${day}.`,
  spaceUsed: (size: string) => `${size} on this phone`,
  privacyTitle: 'Your data',
  privacy:
    'There is no account, no advertising and no tracking. Searches are not saved. Your location is read only when you ask, while you look at the ways from your location, or during a trip with alert, and never leaves this phone. The trip in progress is deleted when it ends, or in the next opening after its time is over. When it opens, the app asks the server whether the city has a new timetable. While you look at a trip that leaves within an hour, it also asks for the live buses of its lines. The server sees only the city, the lines and the internet address of the phone, and keeps nothing. Favorites stay only here, and disappear when you delete them or uninstall the app.',
  deleteFavorites: 'Delete favorites',
  confirmDelete: 'Delete everything saved, in every city?',
  confirm: 'Delete',
  cancel: 'Cancel',
  deleted: 'Favorites deleted.',
  licensesTitle: 'Open source',
  licensesNote:
    'The code of this app is open, with the Apache 2.0 license, and uses the work of many other people.',
  openLicenses: 'See the licenses',
  licenses: 'Licenses',
  andOthers: (names: string, count: number) => `${names} and ${count} more`,
  openSource: 'Open the source',

  kinds: {
    stop: 'Bus stop',
    street: 'Street',
    neighbourhood: 'Neighbourhood',
    transport: 'Station',
    health: 'Health',
    education: 'Education',
    culture: 'Culture and leisure',
    nature: 'Park or square',
    shopping: 'Shopping',
    food: 'Food',
    other: 'Place',
  } satisfies Record<PlaceKind, string>,
  failures: {
    offline:
      'The download needs internet, and the server did not answer. What was downloaded is kept.',
    wrong_answer:
      'The server answered something that is not the city. Try again later.',
    untrusted:
      'The origin of this city could not be confirmed, so nothing was installed. Look for a newer version of the app.',
    trip_running: 'This can only change after the trip in progress.',
    damaged: 'The city files are damaged. Download them again.',
    newer_version: 'This city needs a newer version of the app.',
    storage_full: 'There is not enough space. Free some and try again.',
    cancelled: 'Paused. What was downloaded is kept.',
    core_unavailable:
      'This phone could not start the calculation. Install the app again.',
    location_denied:
      'Without permission, choose the origin by name or on the map.',
    location_off: 'The location of this phone is turned off.',
    location_timeout:
      'The location took too long. Go near a window, or choose by name.',
    unexpected: 'Something went wrong. Try again.',
  } satisfies Record<Failure, string>,
};

export type Messages = typeof en;

const pt: Messages = {
  back: 'Voltar',
  close: 'Fechar',
  tryAgain: 'Tentar de novo',
  about: 'Sobre o app e os dados',
  mapLabel: 'Mapa da cidade',
  opening: 'Abrindo a cidade',

  downloadTitle: city => city,
  downloadText:
    'Horários, ruas e mapa ficam neste celular. Depois disso, não precisa mais de internet.',
  download: size => `Baixar ${size}`,
  downloadMobile: size => `Usar dados móveis para ${size}`,
  mobileWarning: 'Você está nos dados móveis. No Wi-Fi não gasta nada.',
  resume: size => `Baixar os ${size} que faltam`,
  downloading: percent => `${percent}% baixado`,
  pause: 'Pausar',
  checking: 'Vendo o que há para baixar',
  newTimetable: 'Horários novos',
  timetableEnded: 'Seus horários venceram. Há novos.',
  updateReady: 'Já baixou. Toque para usar.',
  updated: 'Horários atualizados.',
  downloadPrivacy: 'Sem conta. Sua localização nunca sai deste celular.',

  whereTo: 'Para onde?',
  whereFrom: 'De onde você sai?',
  setHome: 'Onde é a sua casa?',
  setWork: 'Onde é o seu trabalho?',
  home: 'Casa',
  work: 'Trabalho',
  addHome: 'Adicionar casa',
  addWork: 'Adicionar trabalho',
  edit: 'Editar',
  done: 'Pronto',
  remove: name => `Remover ${name}`,
  tapStops: 'Toque em um ponto no mapa para ver os próximos ônibus dele.',
  tripTo: to => `até ${to}`,

  searchHint: 'Rua e número, ponto ou lugar',
  clear: 'Limpar',
  myLocation: 'Minha localização',
  locating: 'Procurando onde você está',
  onMap: 'Escolher no mapa',
  nothingFound: text =>
    `Nada encontrado para “${text}”. Tente a rua, o bairro ou um lugar conhecido.`,
  usePoint: 'Usar este ponto',
  moveMap: 'Mova o mapa até a marca ficar no lugar.',
  near: name => `Perto de ${name}`,
  mapPoint: 'Ponto no mapa',
  locationWhy:
    'Sua localização serve só para começar a viagem de onde você está. Ela fica neste celular.',
  openSettings: 'Abrir ajustes',

  whichCity: 'Qual cidade?',
  changeCity: 'Trocar de cidade',
  cityNow: name => `Cidade: ${name}. Trocar de cidade`,
  otherCity: 'Escolher outra cidade',
  isOpen: size => `Aberta agora, ${size}`,
  onPhone: size => `${size} neste celular`,
  notOnPhone: 'Ainda não está neste celular',
  listOffline:
    'Sem internet, só funcionam as cidades deste celular. As outras não apareceram.',
  waitDownload: 'Espere o download em andamento, ou pause.',
  cityReady: name => `${name} já está neste celular.`,
  deleteCity: name => `Apagar ${name}`,
  confirmDeleteCity: (name, size) =>
    `Apagar ${name} e liberar ${size}? Os favoritos dela continuam salvos.`,
  cityDeleted: name => `${name} foi apagada.`,

  from: 'De',
  to: 'Para',
  swap: 'Trocar origem e destino',
  leaveNow: 'Saindo agora',
  leaveAt: 'Sair às',
  arriveBy: 'Chegar até',
  leaveNowShort: 'Agora',
  leavingOn: (day, time) => `Saindo ${day} às ${time}`,
  arrivingOn: (day, time) => `Chegando ${day} até ${time}`,
  hour: 'Hora',
  minute: 'Minuto',
  showWays: 'Ver os caminhos',
  calculating: 'Procurando os caminhos',
  today: 'hoje',
  tomorrow: 'amanhã',
  yesterday: 'ontem',
  weekdays: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],

  minutes: count => `${count} min`,
  hours: (hours, minutes) =>
    minutes ? `${hours} h ${minutes} min` : `${hours} h`,
  spokenMinutes: count => (count === 1 ? '1 minuto' : `${count} minutos`),
  between: (start, end) => `${start} às ${end}`,
  then: times => `depois ${times}`,
  transfers: count =>
    count === 0
      ? 'direto'
      : count === 1
      ? '1 baldeação'
      : `${count} baldeações`,
  walking: distance => `${distance} a pé`,
  wholeWalk: (time, distance) => `A pé: ${time}, ${distance}`,
  moreWays: count =>
    count === 1 ? 'Ver mais 1 caminho' : `Ver mais ${count} caminhos`,
  remarks: {
    fastest: 'mais rápido',
    fewestTransfers: 'menos baldeações',
    leastWalking: 'menos a pé',
  },
  outsideWindow: 'Não há nada nesse horário. Estes são os mais próximos.',
  holidayAsSunday: day =>
    `${day} é feriado, e a cidade não publicou o horário. Estes são os de domingo.`,
  holidayAsWeekday: day =>
    `${day} é feriado, e estes são horários de dia útil. Pode faltar ônibus.`,
  useWeekday: 'Usar dia útil',
  useSunday: 'Usar domingo',
  outsideTimetable: day =>
    `Os horários terminam em ${day}. Depois disso, podem ter mudado.`,
  samePlace: 'A origem e o destino são o mesmo lugar.',
  changeDestination: 'Mudar o destino',
  changeOrigin: 'Mudar a origem',
  changeTime: 'Escolher outro horário',
  reasons: {
    originOutsideCity: 'A origem fica fora da área dos ônibus.',
    destinationOutsideCity: 'O destino fica fora da área dos ônibus.',
    noStopNearOrigin: 'Não há ponto de ônibus a até 1 km da origem.',
    noStopNearDestination: 'Não há ponto de ônibus a até 1 km do destino.',
    walkIsBetter: 'Ir a pé é mais rápido que qualquer ônibus.',
    noService: 'Não há ônibus entre esses lugares nas próximas 24 horas.',
    cancelled: 'A busca foi interrompida.',
  },

  saveTrip: 'Salvar esta viagem',
  forgetTrip: 'Tirar esta viagem dos favoritos',
  savePlace: 'Salvar este ponto',
  forgetPlace: 'Tirar este ponto dos favoritos',
  favoritesFull: 'Já existem 50 favoritos. Remova um antes.',
  walkTo: place => `Caminhe até ${place}`,
  destination: 'o destino',
  walkDetail: (time, distance) => `${time}, cerca de ${distance}`,
  wait: time => `Espere ${time}`,
  towards: place => `sentido ${place}`,
  getOff: 'Desça em',
  stopsBetween: count =>
    count === 1 ? '1 ponto no caminho' : `${count} pontos no caminho`,
  estimatedTimes:
    'Horários com ~ são aproximados, porque a cidade os publica assim.',
  aboutTime: time => `cerca de ${time}`,
  leftAlready: 'Este ônibus já saiu. Escolha outro horário.',
  wrongClock: (difference, isAhead) =>
    `O relógio deste celular está ${difference} ${
      isAhead ? 'adiantado' : 'atrasado'
    }. Acerte a hora, porque estes horários dependem dela.`,
  stopsAway: count =>
    count === 1 ? '1 ponto antes do seu' : `${count} pontos antes do seu`,
  yourStopNext: 'O próximo ponto é o seu',
  atYourStop: 'No seu ponto',
  notLeftYet: 'Ainda no ponto inicial da linha',
  seenAgo: seconds =>
    seconds < 60 ? `há ${seconds} s` : `há ${Math.floor(seconds / 60)} min`,
  seeBus: 'Ver no mapa',
  seeTrip: 'Ver a viagem toda',
  liveNote:
    'As posições ao vivo vêm da prefeitura e não mudam os horários calculados.',

  alertMe: 'Avisar a hora de descer',
  replaceTrip: 'Trocar para esta viagem',
  alertFrom: time => `A partir de ${time}, o app pode avisar a hora de descer.`,
  prepareTitle: 'Antes de guardar o celular',
  prepareLocation: 'Localização, só durante a viagem. Ela fica neste celular.',
  prepareNotifications: 'Notificações, para vibrar e tocar com a tela apagada.',
  prepareAttention:
    'Continue atento. GPS, horário e desvios podem falhar, e o aviso é só uma ajuda.',
  begin: 'Começar a viagem',
  beginAnyway: 'Começar assim mesmo',
  tripIssues: {
    noLocation:
      'Sem a localização, o app não tem como saber a hora de avisar. Permita para começar.',
    approximate:
      'Com a localização aproximada, o app segue só o horário. Permita a precisa para um aviso melhor.',
    locationOff:
      'A localização do celular está desligada. O app vai seguir só o horário.',
    noNotifications:
      'As notificações estão desligadas. O celular vai vibrar, mas sem som nem texto.',
  },
  startingTrip: 'Começando a viagem',
  tripStopped: 'A viagem parou',
  allowLocation: 'Permita a localização para continuar.',
  takeLine: (line, place) => `Pegue a ${line} sentido ${place}`,
  takeAt: (stop, time) => `${time}, em ${stop}`,
  stopsUntil: count =>
    count === 1 ? 'Falta 1 ponto' : `Faltam ${count} pontos`,
  getOffAt: stop => `Desça em ${stop}`,
  getOffNext: 'Desça no próximo ponto',
  stopIsNear: 'Seu ponto está chegando',
  checkOutside: stop => `${stop}. Sem GPS: confira lá fora.`,
  passedStop: 'Você passou do seu ponto',
  getOffSoon: 'Desça quando puder',
  lastWalk: 'Última parte da viagem',
  withoutGps: 'Sem GPS. O app segue o horário.',
  offPath: 'O ônibus saiu do caminho',
  offPathWhy: 'Pode ser um desvio ou outra linha.',
  nextStopIs: stop => `Próximo ponto: ${stop}`,
  stillAway: distance => `Faltam ${distance}`,
  thenTake: (line, stop, time) =>
    `Depois, às ${time}, pegue a ${line} em ${stop}`,
  expectedArrival: time => `Chegada prevista: ${time}`,
  endTrip: 'Encerrar viagem',
  confirmEnd: 'Encerrar agora? O app para de acompanhar a viagem.',
  keepTrip: 'Continuar',
  planAgain: 'Achar outro caminho daqui',
  arrived: 'Você chegou',
  tripRunning: 'Viagem em andamento',

  stop: 'Ponto de ônibus',
  goHere: 'Ir para este ponto',
  leaveHere: 'Sair daqui',
  nextBuses: 'Próximos ônibus',
  noBuses: 'Nenhum ônibus sai deste ponto nas próximas 24 horas.',
  inMinutes: count => (count < 1 ? 'agora' : `em ${count} min`),
  wheelchairYes: 'Acessível para cadeira de rodas',
  wheelchairNo: 'Sem acesso para cadeira de rodas',

  aboutTitle: 'De onde vêm os dados',
  timetableSource: 'Horários',
  mapSource: 'Mapa e lugares',
  sourceLine: (credit, license) => `${credit}, ${license}`,
  converted: day =>
    `Convertidos em ${day} para caber neste celular. Os horários vêm de dados públicos e podem estar errados. Este app não é da prefeitura nem das empresas de ônibus.`,
  validUntil: day => `Os horários valem até ${day}.`,
  spaceUsed: size => `${size} neste celular`,
  privacyTitle: 'Seus dados',
  privacy:
    'Não há conta, propaganda nem rastreamento. As buscas não são guardadas. Sua localização só é lida quando você pede, enquanto você olha os caminhos a partir dela ou durante uma viagem com aviso, e nunca sai deste celular. A viagem em andamento é apagada quando termina ou na próxima abertura depois que o horário dela passou. Ao abrir, o app pergunta ao servidor se a cidade tem horários novos. Enquanto você olha uma viagem que sai em até uma hora, ele também pede os ônibus ao vivo das linhas dela. O servidor vê só a cidade, as linhas e o endereço de internet do celular, e não guarda nada. Os favoritos ficam só aqui e somem quando você apaga ou desinstala o app.',
  deleteFavorites: 'Apagar favoritos',
  confirmDelete: 'Apagar tudo o que foi salvo, em todas as cidades?',
  confirm: 'Apagar',
  cancel: 'Cancelar',
  deleted: 'Favoritos apagados.',
  licensesTitle: 'Código aberto',
  licensesNote:
    'O código deste app é aberto, com a licença Apache 2.0, e usa o trabalho de muitas outras pessoas.',
  openLicenses: 'Ver as licenças',
  licenses: 'Licenças',
  andOthers: (names, count) => `${names} e mais ${count}`,
  openSource: 'Abrir a fonte',

  kinds: {
    stop: 'Ponto de ônibus',
    street: 'Rua',
    neighbourhood: 'Bairro',
    transport: 'Estação',
    health: 'Saúde',
    education: 'Educação',
    culture: 'Cultura e lazer',
    nature: 'Parque ou praça',
    shopping: 'Compras',
    food: 'Comida',
    other: 'Lugar',
  },
  failures: {
    offline:
      'Para baixar é preciso internet, e o servidor não respondeu. O que já baixou continua guardado.',
    wrong_answer:
      'O servidor respondeu algo que não é a cidade. Tente mais tarde.',
    untrusted:
      'Não deu para confirmar a origem desta cidade, então nada foi instalado. Procure uma versão mais nova do app.',
    trip_running: 'Isso só pode mudar depois da viagem em andamento.',
    damaged: 'Os arquivos da cidade estão com defeito. Baixe de novo.',
    newer_version: 'Esta cidade precisa de uma versão mais nova do app.',
    storage_full: 'Falta espaço. Libere um pouco e tente de novo.',
    cancelled: 'Pausado. O que já baixou continua guardado.',
    core_unavailable:
      'Este celular não conseguiu iniciar o cálculo. Instale o app de novo.',
    location_denied: 'Sem a permissão, escolha a origem pelo nome ou no mapa.',
    location_off: 'A localização deste celular está desligada.',
    location_timeout:
      'A localização demorou demais. Vá para perto de uma janela ou escolha pelo nome.',
    unexpected: 'Algo deu errado. Tente de novo.',
  },
};

export type Language = 'pt' | 'en';

export function languageOf(locale: string): Language {
  return locale.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

export function phoneLanguage(): Language {
  return languageOf(Intl.DateTimeFormat().resolvedOptions().locale);
}

export function messagesFor(language: Language): Messages {
  return language === 'pt' ? pt : en;
}
