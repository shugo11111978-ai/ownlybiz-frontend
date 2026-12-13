(function(root) {
  'use strict';
  var owner = '', activeSave = null;
  var scheduleOwner = '', scheduleDirty = false, scheduleLoaded = false;
  var friendly = {'America/New_York':'Eastern Time - US & Canada','America/Chicago':'Central Time - US & Canada','America/Denver':'Mountain Time - US & Canada','America/Los_Angeles':'Pacific Time - US & Canada','America/Phoenix':'Arizona Time','America/Anchorage':'Alaska Time','Pacific/Honolulu':'Hawaii Time','Asia/Jerusalem':'Israel Time','Asia/Calcutta':'India Time','Asia/Kolkata':'India Time','Europe/London':'UK Time','Europe/Lisbon':'Portugal Time','Europe/Dublin':'Ireland Time','Australia/Sydney':'Sydney Time','UTC':'Coordinated Universal Time'};
  var countries = {"Europe/Andorra":["AD"],"Asia/Dubai":["AE"],"Asia/Kabul":["AF"],"America/Antigua":["AG"],"America/Anguilla":["AI"],"Europe/Tirane":["AL"],"Asia/Yerevan":["AM"],"Africa/Luanda":["AO"],"Antarctica/McMurdo":["AQ"],"Antarctica/Casey":["AQ"],"Antarctica/Davis":["AQ"],"Antarctica/DumontDUrville":["AQ"],"Antarctica/Mawson":["AQ"],"Antarctica/Palmer":["AQ"],"Antarctica/Rothera":["AQ"],"Antarctica/Syowa":["AQ"],"Antarctica/Troll":["AQ"],"Antarctica/Vostok":["AQ"],"America/Argentina/Buenos_Aires":["AR"],"America/Argentina/Cordoba":["AR"],"America/Argentina/Salta":["AR"],"America/Argentina/Jujuy":["AR"],"America/Argentina/Tucuman":["AR"],"America/Argentina/Catamarca":["AR"],"America/Argentina/La_Rioja":["AR"],"America/Argentina/San_Juan":["AR"],"America/Argentina/Mendoza":["AR"],"America/Argentina/San_Luis":["AR"],"America/Argentina/Rio_Gallegos":["AR"],"America/Argentina/Ushuaia":["AR"],"Pacific/Pago_Pago":["AS"],"Europe/Vienna":["AT"],"Australia/Lord_Howe":["AU"],"Antarctica/Macquarie":["AU"],"Australia/Hobart":["AU"],"Australia/Melbourne":["AU"],"Australia/Sydney":["AU"],"Australia/Broken_Hill":["AU"],"Australia/Brisbane":["AU"],"Australia/Lindeman":["AU"],"Australia/Adelaide":["AU"],"Australia/Darwin":["AU"],"Australia/Perth":["AU"],"Australia/Eucla":["AU"],"America/Aruba":["AW"],"Europe/Mariehamn":["AX"],"Asia/Baku":["AZ"],"Europe/Sarajevo":["BA"],"America/Barbados":["BB"],"Asia/Dhaka":["BD"],"Europe/Brussels":["BE"],"Africa/Ouagadougou":["BF"],"Europe/Sofia":["BG"],"Asia/Bahrain":["BH"],"Africa/Bujumbura":["BI"],"Africa/Porto-Novo":["BJ"],"America/St_Barthelemy":["BL"],"Atlantic/Bermuda":["BM"],"Asia/Brunei":["BN"],"America/La_Paz":["BO"],"America/Kralendijk":["BQ"],"America/Noronha":["BR"],"America/Belem":["BR"],"America/Fortaleza":["BR"],"America/Recife":["BR"],"America/Araguaina":["BR"],"America/Maceio":["BR"],"America/Bahia":["BR"],"America/Sao_Paulo":["BR"],"America/Campo_Grande":["BR"],"America/Cuiaba":["BR"],"America/Santarem":["BR"],"America/Porto_Velho":["BR"],"America/Boa_Vista":["BR"],"America/Manaus":["BR"],"America/Eirunepe":["BR"],"America/Rio_Branco":["BR"],"America/Nassau":["BS"],"Asia/Thimphu":["BT"],"Africa/Gaborone":["BW"],"Europe/Minsk":["BY"],"America/Belize":["BZ"],"America/St_Johns":["CA"],"America/Halifax":["CA"],"America/Glace_Bay":["CA"],"America/Moncton":["CA"],"America/Goose_Bay":["CA"],"America/Blanc-Sablon":["CA"],"America/Toronto":["CA"],"America/Iqaluit":["CA"],"America/Atikokan":["CA"],"America/Winnipeg":["CA"],"America/Resolute":["CA"],"America/Rankin_Inlet":["CA"],"America/Regina":["CA"],"America/Swift_Current":["CA"],"America/Edmonton":["CA"],"America/Cambridge_Bay":["CA"],"America/Inuvik":["CA"],"America/Vancouver":["CA"],"America/Creston":["CA"],"America/Dawson_Creek":["CA"],"America/Fort_Nelson":["CA"],"America/Whitehorse":["CA"],"America/Dawson":["CA"],"Indian/Cocos":["CC"],"Africa/Kinshasa":["CD"],"Africa/Lubumbashi":["CD"],"Africa/Bangui":["CF"],"Africa/Brazzaville":["CG"],"Europe/Zurich":["CH"],"Africa/Abidjan":["CI"],"Pacific/Rarotonga":["CK"],"America/Santiago":["CL"],"America/Coyhaique":["CL"],"America/Punta_Arenas":["CL"],"Pacific/Easter":["CL"],"Africa/Douala":["CM"],"Asia/Shanghai":["CN"],"Asia/Urumqi":["CN"],"America/Bogota":["CO"],"America/Costa_Rica":["CR"],"America/Havana":["CU"],"Atlantic/Cape_Verde":["CV"],"America/Curacao":["CW"],"Indian/Christmas":["CX"],"Asia/Nicosia":["CY"],"Asia/Famagusta":["CY"],"Europe/Prague":["CZ"],"Europe/Berlin":["DE"],"Europe/Busingen":["DE"],"Africa/Djibouti":["DJ"],"Europe/Copenhagen":["DK"],"America/Dominica":["DM"],"America/Santo_Domingo":["DO"],"Africa/Algiers":["DZ"],"America/Guayaquil":["EC"],"Pacific/Galapagos":["EC"],"Europe/Tallinn":["EE"],"Africa/Cairo":["EG"],"Africa/El_Aaiun":["EH"],"Africa/Asmara":["ER"],"Europe/Madrid":["ES"],"Africa/Ceuta":["ES"],"Atlantic/Canary":["ES"],"Africa/Addis_Ababa":["ET"],"Europe/Helsinki":["FI"],"Pacific/Fiji":["FJ"],"Atlantic/Stanley":["FK"],"Pacific/Chuuk":["FM"],"Pacific/Pohnpei":["FM"],"Pacific/Kosrae":["FM"],"Atlantic/Faroe":["FO"],"Europe/Paris":["FR"],"Africa/Libreville":["GA"],"Europe/London":["GB"],"America/Grenada":["GD"],"Asia/Tbilisi":["GE"],"America/Cayenne":["GF"],"Europe/Guernsey":["GG"],"Africa/Accra":["GH"],"Europe/Gibraltar":["GI"],"America/Nuuk":["GL"],"America/Danmarkshavn":["GL"],"America/Scoresbysund":["GL"],"America/Thule":["GL"],"Africa/Banjul":["GM"],"Africa/Conakry":["GN"],"America/Guadeloupe":["GP"],"Africa/Malabo":["GQ"],"Europe/Athens":["GR"],"Atlantic/South_Georgia":["GS"],"America/Guatemala":["GT"],"Pacific/Guam":["GU"],"Africa/Bissau":["GW"],"America/Guyana":["GY"],"Asia/Hong_Kong":["HK"],"America/Tegucigalpa":["HN"],"Europe/Zagreb":["HR"],"America/Port-au-Prince":["HT"],"Europe/Budapest":["HU"],"Asia/Jakarta":["ID"],"Asia/Pontianak":["ID"],"Asia/Makassar":["ID"],"Asia/Jayapura":["ID"],"Europe/Dublin":["IE"],"Asia/Jerusalem":["IL"],"Europe/Isle_of_Man":["IM"],"Asia/Kolkata":["IN"],"Indian/Chagos":["IO"],"Asia/Baghdad":["IQ"],"Asia/Tehran":["IR"],"Atlantic/Reykjavik":["IS"],"Europe/Rome":["IT"],"Europe/Jersey":["JE"],"America/Jamaica":["JM"],"Asia/Amman":["JO"],"Asia/Tokyo":["JP"],"Africa/Nairobi":["KE"],"Asia/Bishkek":["KG"],"Asia/Phnom_Penh":["KH"],"Pacific/Tarawa":["KI"],"Pacific/Kanton":["KI"],"Pacific/Kiritimati":["KI"],"Indian/Comoro":["KM"],"America/St_Kitts":["KN"],"Asia/Pyongyang":["KP"],"Asia/Seoul":["KR"],"Asia/Kuwait":["KW"],"America/Cayman":["KY"],"Asia/Almaty":["KZ"],"Asia/Qyzylorda":["KZ"],"Asia/Qostanay":["KZ"],"Asia/Aqtobe":["KZ"],"Asia/Aqtau":["KZ"],"Asia/Atyrau":["KZ"],"Asia/Oral":["KZ"],"Asia/Vientiane":["LA"],"Asia/Beirut":["LB"],"America/St_Lucia":["LC"],"Europe/Vaduz":["LI"],"Asia/Colombo":["LK"],"Africa/Monrovia":["LR"],"Africa/Maseru":["LS"],"Europe/Vilnius":["LT"],"Europe/Luxembourg":["LU"],"Europe/Riga":["LV"],"Africa/Tripoli":["LY"],"Africa/Casablanca":["MA"],"Europe/Monaco":["MC"],"Europe/Chisinau":["MD"],"Europe/Podgorica":["ME"],"America/Marigot":["MF"],"Indian/Antananarivo":["MG"],"Pacific/Majuro":["MH"],"Pacific/Kwajalein":["MH"],"Europe/Skopje":["MK"],"Africa/Bamako":["ML"],"Asia/Yangon":["MM"],"Asia/Ulaanbaatar":["MN"],"Asia/Hovd":["MN"],"Asia/Macau":["MO"],"Pacific/Saipan":["MP"],"America/Martinique":["MQ"],"Africa/Nouakchott":["MR"],"America/Montserrat":["MS"],"Europe/Malta":["MT"],"Indian/Mauritius":["MU"],"Indian/Maldives":["MV"],"Africa/Blantyre":["MW"],"America/Mexico_City":["MX"],"America/Cancun":["MX"],"America/Merida":["MX"],"America/Monterrey":["MX"],"America/Matamoros":["MX"],"America/Chihuahua":["MX"],"America/Ciudad_Juarez":["MX"],"America/Ojinaga":["MX"],"America/Mazatlan":["MX"],"America/Bahia_Banderas":["MX"],"America/Hermosillo":["MX"],"America/Tijuana":["MX"],"Asia/Kuala_Lumpur":["MY"],"Asia/Kuching":["MY"],"Africa/Maputo":["MZ"],"Africa/Windhoek":["NA"],"Pacific/Noumea":["NC"],"Africa/Niamey":["NE"],"Pacific/Norfolk":["NF"],"Africa/Lagos":["NG"],"America/Managua":["NI"],"Europe/Amsterdam":["NL"],"Europe/Oslo":["NO"],"Asia/Kathmandu":["NP"],"Pacific/Nauru":["NR"],"Pacific/Niue":["NU"],"Pacific/Auckland":["NZ"],"Pacific/Chatham":["NZ"],"Asia/Muscat":["OM"],"America/Panama":["PA"],"America/Lima":["PE"],"Pacific/Tahiti":["PF"],"Pacific/Marquesas":["PF"],"Pacific/Gambier":["PF"],"Pacific/Port_Moresby":["PG"],"Pacific/Bougainville":["PG"],"Asia/Manila":["PH"],"Asia/Karachi":["PK"],"Europe/Warsaw":["PL"],"America/Miquelon":["PM"],"Pacific/Pitcairn":["PN"],"America/Puerto_Rico":["PR"],"Asia/Gaza":["PS"],"Asia/Hebron":["PS"],"Europe/Lisbon":["PT"],"Atlantic/Madeira":["PT"],"Atlantic/Azores":["PT"],"Pacific/Palau":["PW"],"America/Asuncion":["PY"],"Asia/Qatar":["QA"],"Indian/Reunion":["RE"],"Europe/Bucharest":["RO"],"Europe/Belgrade":["RS"],"Europe/Kaliningrad":["RU"],"Europe/Moscow":["RU"],"Europe/Simferopol":["UA"],"Europe/Kirov":["RU"],"Europe/Volgograd":["RU"],"Europe/Astrakhan":["RU"],"Europe/Saratov":["RU"],"Europe/Ulyanovsk":["RU"],"Europe/Samara":["RU"],"Asia/Yekaterinburg":["RU"],"Asia/Omsk":["RU"],"Asia/Novosibirsk":["RU"],"Asia/Barnaul":["RU"],"Asia/Tomsk":["RU"],"Asia/Novokuznetsk":["RU"],"Asia/Krasnoyarsk":["RU"],"Asia/Irkutsk":["RU"],"Asia/Chita":["RU"],"Asia/Yakutsk":["RU"],"Asia/Khandyga":["RU"],"Asia/Vladivostok":["RU"],"Asia/Ust-Nera":["RU"],"Asia/Magadan":["RU"],"Asia/Sakhalin":["RU"],"Asia/Srednekolymsk":["RU"],"Asia/Kamchatka":["RU"],"Asia/Anadyr":["RU"],"Africa/Kigali":["RW"],"Asia/Riyadh":["SA"],"Pacific/Guadalcanal":["SB"],"Indian/Mahe":["SC"],"Africa/Khartoum":["SD"],"Europe/Stockholm":["SE"],"Asia/Singapore":["SG"],"Atlantic/St_Helena":["SH"],"Europe/Ljubljana":["SI"],"Arctic/Longyearbyen":["SJ"],"Europe/Bratislava":["SK"],"Africa/Freetown":["SL"],"Europe/San_Marino":["SM"],"Africa/Dakar":["SN"],"Africa/Mogadishu":["SO"],"America/Paramaribo":["SR"],"Africa/Juba":["SS"],"Africa/Sao_Tome":["ST"],"America/El_Salvador":["SV"],"America/Lower_Princes":["SX"],"Asia/Damascus":["SY"],"Africa/Mbabane":["SZ"],"America/Grand_Turk":["TC"],"Africa/Ndjamena":["TD"],"Indian/Kerguelen":["TF"],"Africa/Lome":["TG"],"Asia/Bangkok":["TH"],"Asia/Dushanbe":["TJ"],"Pacific/Fakaofo":["TK"],"Asia/Dili":["TL"],"Asia/Ashgabat":["TM"],"Africa/Tunis":["TN"],"Pacific/Tongatapu":["TO"],"Europe/Istanbul":["TR"],"America/Port_of_Spain":["TT"],"Pacific/Funafuti":["TV"],"Asia/Taipei":["TW"],"Africa/Dar_es_Salaam":["TZ"],"Europe/Kyiv":["UA"],"Africa/Kampala":["UG"],"Pacific/Midway":["UM"],"Pacific/Wake":["UM"],"America/New_York":["US"],"America/Detroit":["US"],"America/Kentucky/Louisville":["US"],"America/Kentucky/Monticello":["US"],"America/Indiana/Indianapolis":["US"],"America/Indiana/Vincennes":["US"],"America/Indiana/Winamac":["US"],"America/Indiana/Marengo":["US"],"America/Indiana/Petersburg":["US"],"America/Indiana/Vevay":["US"],"America/Chicago":["US"],"America/Indiana/Tell_City":["US"],"America/Indiana/Knox":["US"],"America/Menominee":["US"],"America/North_Dakota/Center":["US"],"America/North_Dakota/New_Salem":["US"],"America/North_Dakota/Beulah":["US"],"America/Denver":["US"],"America/Boise":["US"],"America/Phoenix":["US"],"America/Los_Angeles":["US"],"America/Anchorage":["US"],"America/Juneau":["US"],"America/Sitka":["US"],"America/Metlakatla":["US"],"America/Yakutat":["US"],"America/Nome":["US"],"America/Adak":["US"],"Pacific/Honolulu":["US"],"America/Montevideo":["UY"],"Asia/Samarkand":["UZ"],"Asia/Tashkent":["UZ"],"Europe/Vatican":["VA"],"America/St_Vincent":["VC"],"America/Caracas":["VE"],"America/Tortola":["VG"],"America/St_Thomas":["VI"],"Asia/Ho_Chi_Minh":["VN"],"Pacific/Efate":["VU"],"Pacific/Wallis":["WF"],"Pacific/Apia":["WS"],"Asia/Aden":["YE"],"Indian/Mayotte":["YT"],"Africa/Johannesburg":["ZA"],"Africa/Lusaka":["ZM"],"Africa/Harare":["ZW"]};
  function label(zone) {
    return friendly[zone] || zone.replace(/_/g,' ').split('/').reverse().join(' · ');
  }
  function countryText(zone) {
    try { var names = new Intl.DisplayNames(['en'],{type:'region'}); return (countries[zone] || []).map(function(code){return names.of(code);}).join(' '); } catch (_) { return (countries[zone] || []).join(' '); }
  }
  function preview() {
    var select = document.getElementById('sfield-timezone'), note = document.getElementById('availability-timezone-preview');
    if(note) note.textContent = select && valid(select.value) ? label(select.value) + ' · ' + new Intl.DateTimeFormat('en-US',{timeZone:select.value,hour:'numeric',minute:'2-digit',timeZoneName:'shortOffset'}).format(new Date()) + ' now' : '';
  }
  function availabilityReady() {
    var context = capture();
    return !!(context && scheduleLoaded && scheduleOwner === context.principal);
  }
  var dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var savedSignature = '', inactiveExtras = [], savedRevision = 0;
  function windowRow(day, start, end) {
    var row = document.createElement('div');
    row.className = 'availability-window';
    ['start','end'].forEach(function(kind) {
      if(kind === 'end') row.append(document.createTextNode('–'));
      var input = document.createElement('input');
      input.type = 'time';
      input.required = true;
      input.className = 'settings-field-input';
      input.dataset.bound = kind;
      input.setAttribute('aria-label', dayNames[day] + ' ' + kind + ' time');
      input.value = kind === 'start' ? start : end;
      row.append(input);
    });
    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'availability-action availability-remove';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label','Remove this ' + dayNames[day] + ' time interval');
    row.append(remove);
    return row;
  }
  function editDay(day, rows) {
    var entry = document.createElement('div');
    entry.className = 'availability-day';
    entry.dataset.day = day;
    entry.innerHTML = '<label class="availability-day-label"><input class="availability-day-toggle" type="checkbox"></label>' +
      '<span class="availability-off">Off</span><div class="availability-times"><div class="availability-windows"></div>' +
      '<button type="button" class="availability-action availability-add">Add hours</button></div>';
    var toggle = entry.querySelector('input');
    toggle.parentNode.append(document.createTextNode(dayNames[day]));
    var active = rows.filter(function(row){return row.is_active;});
    toggle.checked = active.length > 0;
    var times = entry.querySelector('.availability-times');
    times.hidden = !toggle.checked;
    entry.querySelector('.availability-off').hidden = toggle.checked;
    var windows = entry.querySelector('.availability-windows');
    // Some existing schedules contain both open and previously disabled windows on a day.
    if(active.length) inactiveExtras.push.apply(inactiveExtras,rows.filter(function(row){return !row.is_active;}));
    var visible = active.length ? active : rows;
    if(!visible.length) visible = [{start_time:'09:00',end_time:'17:00'}];
    visible.forEach(function(row){ windows.append(windowRow(day,row.start_time,row.end_time)); });
    return entry;
  }
  function tidyRows(rows) {
    return rows.map(function(row){
      return {day_of_week:Number(row.day_of_week), start_time:String(row.start_time).slice(0,5), end_time:String(row.end_time).slice(0,5),
        is_active:[true,1,'1','true'].includes(row.is_active) ? 1 : 0};
    }).sort(function(a,b){return a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time) || a.end_time.localeCompare(b.end_time) || b.is_active - a.is_active;});
  }
  function applyAvailability(rows, force) {
    if(!Array.isArray(rows)) return;
    var context = capture(), identity = context && context.principal;
    var fieldset = document.getElementById('avail-weekly-hours'), host = document.getElementById('avail-weekdays');
    if(!identity || !fieldset || !host) return;
    if(scheduleOwner !== identity) {
      scheduleOwner = identity; scheduleDirty = false; scheduleLoaded = false; savedSignature = ''; savedRevision++;
    }
    if(scheduleDirty && !force) return;
    var canonical = tidyRows(rows), signature = JSON.stringify(canonical);
    if(scheduleLoaded && signature === savedSignature && !force) return;
    inactiveExtras = [];
    host.replaceChildren(...[1,2,3,4,5,6,0].map(function(day){
      return editDay(day,canonical.filter(function(row){return row.day_of_week === day;}));
    }));
    savedSignature = signature;
    scheduleLoaded = true;
    scheduleDirty = false;
    fieldset.disabled = false;
  }
  function collectAvailability() {
    if(!availabilityReady()) throw new Error('Wait for your saved hours to load before saving.');
    var rows = inactiveExtras.slice();
    var days = document.querySelectorAll('#avail-weekdays .availability-day');
    if(days.length !== 7) throw new Error('Your working hours could not be loaded. Refresh and try again.');
    days.forEach(function(dayRow) {
      var day = Number(dayRow.dataset.day), on = dayRow.querySelector('.availability-day-toggle').checked;
      var intervals = [];
      dayRow.querySelectorAll('.availability-window').forEach(function(row) {
        var start = row.querySelector('[data-bound="start"]'), end = row.querySelector('[data-bound="end"]');
        if(!start.value || !end.value || start.value >= end.value) {
          if(!on) return;
          (!start.value ? start : end).focus();
          throw new Error('Choose an end time after the start time for ' + dayNames[day] + '.');
        }
        if(on && intervals.some(function(prior){return prior.start_time < end.value && prior.end_time > start.value;})) {
          start.focus();
          throw new Error(dayNames[day] + ' has overlapping hours. Adjust the intervals before saving.');
        }
        intervals.push({day_of_week:day,start_time:start.value,end_time:end.value,is_active:on ? 1 : 0});
      });
      rows.push.apply(rows,intervals);
    });
    return rows;
  }
  function availabilitySaved(rows, revision) {
    if(!availabilityReady() || revision !== savedRevision) return;
    savedSignature = JSON.stringify(tidyRows(rows));
    scheduleDirty = false;
  }
  function editHours(event) {
    var target = event.target, day = target.closest('.availability-day');
    if(!day || !availabilityReady()) return;
    var windows = day.querySelector('.availability-windows');
    if(event.type === 'change' && target.matches('.availability-day-toggle')) {
      day.querySelector('.availability-times').hidden = !target.checked;
      day.querySelector('.availability-off').hidden = target.checked;
    } else if(event.type === 'click' && target.matches('.availability-add')) {
      var next = windowRow(Number(day.dataset.day),'','');
      windows.append(next);
      next.querySelector('input').focus();
    } else if(event.type === 'click' && target.matches('.availability-remove') && windows.children.length > 1) {
      target.closest('.availability-window').remove();
      day.querySelector('.availability-add').focus();
    } else if(event.type !== 'input' || !target.matches('input[type="time"]')) return;
    scheduleDirty = true;
    savedRevision++;
  }

  function valid(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try { new Intl.DateTimeFormat('en-US', {timeZone:value.trim()}).format(new Date(0)); return true; }
    catch (_) { return false; }
  }
  function populate(select, value) {
    if (!select) return;
    var selected = valid(value) ? value.trim() : '';
    var zones = (root.OB_GROUP_TIMEZONES || ['UTC','America/New_York','America/Los_Angeles','Europe/London','Australia/Sydney']).slice();
    try { if (Intl.supportedValuesOf) zones = zones.concat(Intl.supportedValuesOf('timeZone')); } catch (_) {}
    if (selected) zones.push(selected);
    zones = Array.from(new Set(zones)).filter(valid).sort();
    select.replaceChildren(new Option('Choose your booking timezone', ''));
    var search=document.getElementById('availability-timezone-search');
    var query=String(search && search.value || '').trim().toLowerCase();
    var groups={};
    var detected='';
    try { detected=Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) {}
    if(valid(detected) && zones.indexOf(detected)<0) zones.push(detected);
    zones.sort(function(a,b){return label(a).localeCompare(label(b));}).forEach(function(zone) {
      if(query && zone!==selected && (label(zone)+' '+zone+' '+countryText(zone)).toLowerCase().indexOf(query)<0) return;
      var region=zone===selected ? 'Selected timezone' : zone===detected ? 'Your device timezone' : zone.indexOf('America/')===0 && (countries[zone]||[]).some(function(code){return code==='US'||code==='CA';}) ? 'US & Canada' : zone.split('/')[0];
      if(!groups[region]) { groups[region]=document.createElement('optgroup');groups[region].label=region; }
      groups[region].appendChild(new Option(label(zone),zone));
    });
    var order=['Selected timezone','Your device timezone','US & Canada','Europe','Asia','Australia','Pacific','America','Africa','Atlantic','Indian','Antarctica','Arctic','UTC'];
    Object.keys(groups).sort(function(a,b){
      var ai=order.indexOf(a),bi=order.indexOf(b);
      return (ai<0?order.length:ai)-(bi<0?order.length:bi) || a.localeCompare(b);
    }).forEach(function(region){select.appendChild(groups[region]);});
    select.value = selected;
    preview();
  }
  function renderSaved(value) {
    var note = document.getElementById('availability-timezone-status');
    if (note) note.textContent = valid(value)
      ? 'Booking hours use ' + label(value.trim()) + ' (' + value.trim() + ')' + '. Existing appointments keep their saved timezone.'
      : 'Choose and save your timezone here before clients can book appointments. Then review and save your working hours below.';
  }
  function capture() {
    var context = root.OB_CLIENT_CONTEXT;
    if (!context || !context.capture || !context.isCurrent) return null;
    if (root.obSupportSessionActive && root.obSupportSessionActive()) return null;
    var snapshot = context.capture('availability-timezone');
    return snapshot && snapshot.role === 'expert' && snapshot.token && snapshot.principal && context.isCurrent(snapshot, {exactCredential:true}) ? snapshot : null;
  }
  function current(operation) {
    return !!(operation && activeSave === operation && root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.isCurrent(operation.context, {exactCredential:true})
      && operation.select === document.getElementById('sfield-timezone'));
  }
  function status(message) {
    var node = document.getElementById('availability-timezone-save-status');
    if (node) node.textContent = message;
  }
  function applyProfile(profile) {
    if (!profile || !Object.prototype.hasOwnProperty.call(profile, 'timezone')) return;
    var select = document.getElementById('sfield-timezone');
    var context = capture(), identity = context && context.principal || '';
    var ownerChanged = owner !== identity;
    if (ownerChanged) {
      owner = identity;
      activeSave = null;
      if (select) delete select.dataset.obUserEdited;
      var button = document.getElementById('availability-timezone-save');
      if (button) { button.disabled = false; button.textContent = 'Save timezone'; }
      status('');
    }
    // Availability owns its unsaved choice independently of Profile fields.
    if (select && (ownerChanged || select.dataset.obUserEdited !== '1' && document.activeElement !== select)) populate(select, profile.timezone);
    renderSaved(profile.timezone);
  }
  async function save() {
    var select = document.getElementById('sfield-timezone');
    if (!select || activeSave) return false;
    var zone = String(select.value || '').trim();
    if (!valid(zone)) { status('Choose a valid booking timezone before saving.'); select.focus(); return false; }
    var context = capture();
    if (!context) { status('Sign in with your expert account to save your booking timezone.'); return false; }
    var operation = {context:context,select:select};
    activeSave = operation; owner = context.principal;
    var button = document.getElementById('availability-timezone-save');
    if (button) { button.disabled = true; button.textContent = 'Saving timezone…'; }
    status('Saving timezone…');
    try {
      var base = String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/+$/, '');
      var response = await fetch(base + '/api/experts/me/profile', {method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer ' + context.token},body:JSON.stringify({timezone:zone}),signal:context.signal});
      var result = await response.json().catch(function() { return {}; });
      if (!current(operation)) return false;
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Your timezone could not be saved. Please try again.');
      root._currentExpert = Object.assign(root._currentExpert || {}, {timezone:zone});
      if (select.value === zone) delete select.dataset.obUserEdited;
      renderSaved(zone);
      status(select.value === zone ? 'Timezone saved. Review your working hours below.' : 'Timezone saved. Your newer selection has not been saved.');
      try {
        if (typeof root.ownlybizLaunchStatusPatch === 'function') root.ownlybizLaunchStatusPatch({profile:{timezone:zone}});
        if (typeof root.ownlybizLaunchStatusRefresh === 'function') Promise.resolve(root.ownlybizLaunchStatusRefresh(true)).catch(function() {});
      } catch (_) {}
      return true;
    } catch (error) {
      if (current(operation)) status(error.message || 'Your timezone could not be saved. Please try again.');
      return false;
    } finally {
      if (activeSave === operation) {
        activeSave = null;
        if (button) { button.disabled = false; button.textContent = 'Save timezone'; }
      }
    }
  }
  function init() {
    var select = document.getElementById('sfield-timezone');
    if (!select) return;
    populate(select, select.value);
    var search=document.getElementById('availability-timezone-search');
    if(search) search.addEventListener('input',function(){populate(select,select.value);});
    var week = document.getElementById('avail-weekdays');
    if(week) ['input','click','change'].forEach(function(event){week.addEventListener(event,editHours);});
    select.addEventListener('change', function() { preview(); select.dataset.obUserEdited = '1'; status('Your timezone selection has not been saved.'); });
  }
  root.OB_EXPERT_TIMEZONE = Object.freeze({label:label,applyAvailability:applyAvailability,availabilityReady:availabilityReady,availabilitySaved:availabilitySaved,collectAvailability:collectAvailability,availabilityRevision:function(){return savedRevision;},valid:valid, populate:populate, applyProfile:applyProfile, renderSaved:renderSaved, save:save});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
