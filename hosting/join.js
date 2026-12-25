// The code follows the #, so it never reaches the web server. The address must match desktop/JoinLink.cs.
const APP_LINK = 'stremio-party://join/';
const CODE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;

const code = window.location.hash.slice(1).toUpperCase();
if (CODE.test(code)) {
    document.getElementById('ready').hidden = false;
    document.getElementById('code').textContent = code;
    document.getElementById('open').href = APP_LINK + code;
    window.location.href = APP_LINK + code;
} else {
    document.getElementById('invalid').hidden = false;
}
