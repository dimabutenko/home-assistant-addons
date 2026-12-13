import { connectGanCube } from 'gan-web-bluetooth';
import { isValidState, normalizeMac } from './cube.js';

const MAX_SHOWN_MOVES = 60;
const STATE_TIMEOUT_MS = 4000;

const $ = (id) => document.getElementById(id);
const ui = {
    connect: $('connect'), status: $('status'), battery: $('battery'), warning: $('warning'),
    net: $('net'), count: $('count'), moves: $('moves'), clear: $('clear'), reset: $('reset'), mac: $('mac'),
};

let connection = null;
let stateTimer = null;
let commands = Promise.resolve();
const moves = [];
let moveCount = 0;

// The net: six faces of nine stickers, in the URFDLB order of the facelet string.
const stickers = [...'URFDLB'].flatMap((face) => {
    const element = document.createElement('div');
    element.className = 'face';
    element.style.gridArea = face.toLowerCase();
    ui.net.append(element);
    return Array.from({ length: 9 }, () => element.appendChild(document.createElement('i')));
});

function drawFacelets(facelets) {
    stickers.forEach((sticker, i) => { sticker.className = facelets?.[i] ?? ''; });
}

function drawMoves() {
    ui.count.textContent = moveCount;
    ui.moves.textContent = moves.join(' ');
}

function warn(text) {
    ui.warning.textContent = text;
    ui.warning.hidden = !text;
}

/** Why Web Bluetooth cannot work here, or an empty string. */
function bluetoothProblem() {
    if (!window.isSecureContext) return 'Bluetooth needs HTTPS. Open Home Assistant through its https:// address.';
    if (!navigator.bluetooth) return 'This browser has no Web Bluetooth. Use Chrome or Edge (Bluefy on iPhone).';
    if (document.featurePolicy?.allowsFeature('bluetooth') === false) return 'Bluetooth is blocked inside this frame.';
    return '';
}

/** The cube handles one Bluetooth write at a time, so commands are queued. */
function send(type) {
    const target = connection;
    if (!target) return;
    commands = commands
        .then(() => target.sendCubeCommand({ type }))
        .catch((error) => console.warn(type, error));
}

function onDisconnected(message = 'Disconnected') {
    clearTimeout(stateTimer);
    connection = null;
    ui.status.textContent = message;
    ui.connect.textContent = 'Connect cube';
    ui.reset.disabled = true;
    ui.battery.textContent = '';
    drawFacelets(null);
}

function onCubeEvent(event) {
    switch (event.type) {
        case 'MOVE':
            moveCount += 1;
            moves.push(event.move);
            if (moves.length > MAX_SHOWN_MOVES) moves.shift();
            drawMoves();
            send('REQUEST_FACELETS');
            break;
        case 'FACELETS':
            if (!isValidState(event.facelets, event.state)) return;
            if (stateTimer !== null) {
                // First readable state: the MAC address is right, remember it.
                clearTimeout(stateTimer);
                stateTimer = null;
                ui.mac.value = connection.deviceMAC;
                rememberMac(connection.deviceMAC);
                ui.status.textContent = `Connected: ${connection.deviceName}`;
                ui.reset.disabled = false;
                warn('');
            }
            drawFacelets(event.facelets);
            break;
        case 'BATTERY':
            ui.battery.textContent = `Battery ${event.batteryLevel}%`;
            break;
        case 'DISCONNECT':
            onDisconnected();
            break;
    }
}

/** Kept by the add-on, so every phone and computer gets it. The URL is relative for ingress. */
function rememberMac(mac) {
    fetch('api/cube', { method: 'PUT', body: JSON.stringify({ mac }) })
        .catch((error) => console.warn('Saving the cube address failed', error));
}

async function loadMac() {
    try {
        const { mac } = await (await fetch('api/cube')).json();
        if (mac && !ui.mac.value) ui.mac.value = mac;
    } catch (error) {
        console.warn('Loading the cube address failed', error);
    }
}

async function provideMac(_device, isFallbackCall) {
    const typed = normalizeMac(ui.mac.value);
    if (!typed && !isFallbackCall) ui.status.textContent = 'Looking for the cube address...';
    return typed;
}

/** Automatic detection failed: say why and show the input. */
function askForMac() {
    const canDetect = typeof window.BluetoothDevice?.prototype.watchAdvertisements === 'function';
    const reason = canDetect
        ? 'The cube address was not detected. Turn a face to wake the cube and try again, or type the address below.'
        : 'This browser cannot detect the cube address. Enable chrome://flags/#enable-experimental-web-platform-features (edge://flags in Edge) and restart the browser, or type the address below.';
    warn(reason);
    ui.mac.closest('details').open = true;
}

async function connect() {
    if (ui.mac.value.trim() && !normalizeMac(ui.mac.value)) {
        warn('The MAC address must look like AA:BB:CC:DD:EE:FF.');
        return;
    }
    warn('');
    ui.connect.disabled = true;
    ui.status.textContent = 'Choose the cube...';
    try {
        const cube = await connectGanCube(provideMac);
        connection = cube;
        ui.connect.textContent = 'Disconnect';
        ui.status.textContent = 'Reading the cube state...';
        stateTimer = setTimeout(async () => {
            await cube.disconnect();
            onDisconnected('Not connected');
            warn('The cube sent no readable data. The MAC address is probably wrong.');
        }, STATE_TIMEOUT_MS);
        cube.events$.subscribe(onCubeEvent);
        // Moves are reported only after the first state has been received.
        send('REQUEST_FACELETS');
        send('REQUEST_BATTERY');
    } catch (error) {
        onDisconnected('Not connected');
        // NotFoundError means the user closed the device chooser.
        if (error.message.includes('MAC address')) askForMac();
        else if (error.name !== 'NotFoundError') warn(error.message);
    } finally {
        ui.connect.disabled = false;
    }
}

ui.connect.addEventListener('click', async () => {
    if (!connection) return connect();
    await connection.disconnect();
    onDisconnected();
});

ui.clear.addEventListener('click', () => {
    moves.length = 0;
    moveCount = 0;
    drawMoves();
});

ui.reset.addEventListener('click', () => {
    send('REQUEST_RESET');
    send('REQUEST_FACELETS');
});

loadMac();

const problem = bluetoothProblem();
if (problem) {
    warn(problem);
    ui.connect.disabled = true;
}
