const token = location.hash.slice(1);
if (/^[a-f0-9]{32}$/.test(token)) document.title = 'Site Widget ' + token;
