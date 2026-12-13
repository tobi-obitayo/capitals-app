/**
 * Daily Capitals data: every UN member (193) hand-rated by how well-known its capital is, 1 (everyone knows it)
 * to 5 (few people do), plus the Sunday theme lists. Names are the `k` keys from `src/data.ts`.
 *
 * Changing a tier or a theme changes which countries later puzzles pick: puzzles already played stay in players'
 * saved results, but `tests/daily.test.ts` snapshots the first puzzles so an edit can't change them unnoticed.
 */
export type DailyTier=1|2|3|4|5;

export const TIERS:Record<DailyTier,readonly string[]>={
  1:[
    "France","Japan","United States","Egypt","Australia","United Kingdom","Germany","Italy","Spain","Russia",
    "China","Greece","Ireland","Argentina","Mexico","Thailand","Netherlands","Portugal","Austria","Czechia",
    "Hungary","Belgium","Denmark","Sweden","Canada","India","Poland","Singapore","Iraq","Ukraine","Finland",
  ],
  2:[
    "Kenya","Peru","Norway","South Korea","Cuba","Turkey","Iceland","Switzerland","Brazil","Chile",
    "Colombia","Venezuela","Indonesia","Philippines","Malaysia","Iran","Afghanistan","Saudi Arabia","Lebanon","Syria",
    "North Korea","Kuwait","Monaco","Luxembourg","Ethiopia","Pakistan","Bangladesh","Nepal","Qatar","United Arab Emirates",
    "Jordan","Romania","Serbia","Croatia","New Zealand","Panama","Israel","Libya","Tunisia","Algeria",
  ],
  3:[
    "Vietnam","Ghana","Paraguay","Uzbekistan","Jamaica","Morocco","Nigeria","South Africa","Bulgaria","Somalia",
    "Ecuador","Sudan","Uruguay","Senegal","Zimbabwe","Uganda","Angola","DR Congo","Cambodia","Kazakhstan",
    "Georgia","Armenia","Azerbaijan","Estonia","Latvia","Lithuania","Slovakia","Slovenia","Belarus","Albania",
    "Bosnia and Herzegovina","Cyprus","Malta","Oman","Yemen","Bahrain","Mongolia","Costa Rica","Guatemala","Dominican Republic",
    "Haiti","Bahamas",
  ],
  4:[
    "Burkina Faso","Kyrgyzstan","Suriname","Laos","Saint Lucia","Mozambique","Rwanda","Zambia","Namibia","Botswana",
    "Madagascar","Mali","Cameroon","Liberia","Sierra Leone","Gabon","Tanzania","Bolivia","Myanmar","Tajikistan",
    "Turkmenistan","Bhutan","Maldives","Moldova","Montenegro","North Macedonia","Andorra","Liechtenstein","San Marino","Honduras",
    "Nicaragua","El Salvador","Belize","Barbados","Trinidad and Tobago","Guyana","Fiji","Papua New Guinea","Malawi","Niger",
    "Djibouti","Rep. of the Congo",
  ],
  5:[
    "Palau","Nauru","Burundi","Sri Lanka","Equatorial Guinea","Côte d'Ivoire","Brunei","Mauritania","The Gambia","Cabo Verde",
    "Guinea-Bissau","Guinea","Togo","Benin","Chad","Central African Republic","São Tomé and Príncipe","Eritrea","South Sudan","Seychelles",
    "Comoros","Mauritius","Eswatini","Lesotho","Timor-Leste","Antigua and Barbuda","Dominica","Grenada","Saint Kitts and Nevis","Saint Vincent and the Grenadines",
    "Kiribati","Marshall Islands","Micronesia","Samoa","Solomon Islands","Tonga","Tuvalu","Vanuatu",
  ],
};

export const TIER_OF:Record<string,DailyTier>=Object.fromEntries(
  (Object.entries(TIERS) as unknown as [string,readonly string[]][]).flatMap(([t,ks])=>ks.map(k=>[k,Number(t) as DailyTier])),
);

/** Sunday themes, in the order they rotate */
export const THEME_NAMES=["Islands","Landlocked","Caribbean & Pacific","Not the biggest city","Former USSR","Same name as the country"] as const;
export type ThemeName=typeof THEME_NAMES[number];

export const THEMES:Record<ThemeName,readonly string[]>={
  /** island nations (Australia counts as a continent) */
  "Islands":[
    "Japan","United Kingdom","Ireland","Singapore","Iceland","Cuba","Philippines","Indonesia","New Zealand",
    "Jamaica","Haiti","Dominican Republic","Bahamas","Malta","Cyprus","Bahrain",
    "Madagascar","Maldives","Barbados","Trinidad and Tobago","Saint Lucia","Fiji","Papua New Guinea",
    "Sri Lanka","Mauritius","Seychelles","Comoros","Cabo Verde","São Tomé and Príncipe","Brunei","Timor-Leste",
    "Grenada","Dominica","Antigua and Barbuda","Saint Kitts and Nevis","Saint Vincent and the Grenadines",
    "Solomon Islands","Vanuatu","Samoa","Tonga","Tuvalu","Kiribati","Marshall Islands","Micronesia","Palau","Nauru",
  ],
  /** no coastline on the open sea (the Caspian doesn't count) */
  "Landlocked":[
    "Austria","Czechia","Hungary",
    "Switzerland","Luxembourg","Afghanistan","Nepal","Ethiopia","Serbia",
    "Paraguay","Uzbekistan","Zimbabwe","Uganda","Kazakhstan","Armenia","Azerbaijan","Slovakia","Belarus","Mongolia",
    "Burkina Faso","Kyrgyzstan","Laos","Zambia","Botswana","Mali","Bolivia","Tajikistan","Turkmenistan","Bhutan",
    "Moldova","North Macedonia","Andorra","Liechtenstein","San Marino","Malawi","Niger","Rwanda",
    "Burundi","Chad","Central African Republic","South Sudan","Eswatini","Lesotho",
  ],
  "Caribbean & Pacific":[
    "Cuba","New Zealand",
    "Jamaica","Haiti","Dominican Republic","Bahamas",
    "Saint Lucia","Barbados","Trinidad and Tobago","Fiji","Papua New Guinea",
    "Grenada","Dominica","Antigua and Barbuda","Saint Kitts and Nevis","Saint Vincent and the Grenadines",
    "Solomon Islands","Vanuatu","Samoa","Tonga","Tuvalu","Kiribati","Marshall Islands","Micronesia","Palau","Nauru",
  ],
  /** the capital isn't the country's largest city */
  "Not the biggest city":[
    "Australia","Canada","United States","India","China",
    "Brazil","Turkey","Switzerland","New Zealand","Pakistan","United Arab Emirates","Philippines",
    "Nigeria","South Africa","Morocco","Vietnam","Kazakhstan","Ecuador","Malta",
    "Tanzania","Bolivia","Myanmar","Cameroon","Liechtenstein","San Marino","Belize",
    "Côte d'Ivoire","Sri Lanka","Burundi","Equatorial Guinea","Benin","Palau","Micronesia",
  ],
  "Former USSR":[
    "Russia","Ukraine",
    "Georgia","Armenia","Azerbaijan","Estonia","Latvia","Lithuania","Belarus","Kazakhstan","Uzbekistan",
    "Moldova","Kyrgyzstan","Tajikistan","Turkmenistan",
  ],
  /** the capital is named after (or the same as) the country */
  "Same name as the country":[
    "Singapore","Mexico",
    "Kuwait","Monaco","Luxembourg","Panama",
    "Guatemala",
    "Djibouti","San Marino","Andorra",
    "São Tomé and Príncipe",
  ],
};
