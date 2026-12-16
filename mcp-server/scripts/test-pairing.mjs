import assert from 'node:assert/strict';
import { AdbService } from '../dist/services/adb-service.js';

// 1. Parse adb mdns services output
{
  const svc = new AdbService();
  svc.execAdb = async (args) => {
    if (args[0] === 'mdns' && args[1] === 'services') {
      return {
        stdout: [
          'List of discovered mdns services',
          'ADB_WIFI_a1b2c3d4\t_adb-tls-pairing._tcp\t192.168.1.4:37482',
          'adb-XYZ-123\t_adb-tls-connect._tcp\t192.168.1.4:33043',
        ].join('\n'),
        stderr: '',
        exitCode: 0,
      };
    }
    return { stdout: '', stderr: '', exitCode: 0 };
  };
  // Bypass live dns-sd in unit test by stubbing browseDnsSd
  svc.browseDnsSd = async () => [];
  const discovered = await svc.discoverMdnsServices();
  assert.equal(discovered.length, 2);
  assert.deepEqual(
    discovered.map((d) => `${d.serviceType}:${d.ip}:${d.port}`),
    ['_adb-tls-pairing._tcp:192.168.1.4:37482', '_adb-tls-connect._tcp:192.168.1.4:33043']
  );
}

// 2. QR pairing lifecycle + concurrency guard
{
  const svc = new AdbService();
  const qr = svc.startQrPairing();
  assert.match(qr.payload, /^WIFI:T:ADB;S:ADB_WIFI_[0-9a-f]{8};P:[0-9a-f]{12};;$/);
  assert.ok(qr.qrDataUrl.startsWith('data:image/svg+xml;base64,'));

  let pairCalls = 0;
  svc.discoverMdnsServices = async (types) => {
    if (types.includes('_adb-tls-pairing._tcp')) {
      return [
        {
          instanceName: qr.serviceName,
          serviceType: '_adb-tls-pairing._tcp',
          ip: '192.168.1.4',
          port: 41234,
          source: 'bonjour',
        },
      ];
    }
    return [
      {
        instanceName: 'adb-test',
        serviceType: '_adb-tls-connect._tcp',
        ip: '192.168.1.4',
        port: 33043,
        source: 'bonjour',
      },
    ];
  };
  svc.execAdb = async (args) => {
    if (args[0] === 'pair') {
      pairCalls++;
      await new Promise((r) => setTimeout(r, 40));
      return { stdout: 'Successfully paired to 192.168.1.4:41234', stderr: '', exitCode: 0 };
    }
    if (args[0] === 'connect') {
      return { stdout: 'connected to 192.168.1.4:33043', stderr: '', exitCode: 0 };
    }
    return { stdout: '', stderr: '', exitCode: 0 };
  };

  const [p1, p2] = await Promise.all([svc.pollQrPairing(qr.sessionId), svc.pollQrPairing(qr.sessionId)]);
  assert.equal(pairCalls, 1);
  assert.ok([p1.status, p2.status].includes('connected'));
  const done = p1.status === 'connected' ? p1 : p2;
  assert.equal(done.connectAddress, '192.168.1.4:33043');
  assert.equal(done.connectPort, 33043);
}

// 3. Pair device input normalization + auto-connect on success
{
  const svc = new AdbService();
  const seenArgs = [];
  svc.execAdb = async (args) => {
    seenArgs.push(args);
    if (args[0] === 'pair') {
      return { stdout: 'Successfully paired to 192.168.1.4:37482', stderr: '', exitCode: 0 };
    }
    if (args[0] === 'devices') {
      return { stdout: 'List of devices attached\n', stderr: '', exitCode: 0 };
    }
    if (args[0] === 'connect') {
      return { stdout: 'connected to 192.168.1.4:33043', stderr: '', exitCode: 0 };
    }
    return { stdout: '', stderr: '', exitCode: 0 };
  };
  svc.discoverMdnsServices = async () => [
    {
      instanceName: 'adb-test',
      serviceType: '_adb-tls-connect._tcp',
      ip: '192.168.1.4',
      port: 33043,
      source: 'bonjour',
    },
  ];

  const res = await svc.pairDevice('192.168.1.4:37482', Number.NaN, '123 456');
  assert.equal(res.success, true);
  assert.equal(res.connected, true);
  assert.equal(res.connectAddress, '192.168.1.4:33043');
  assert.equal(res.connectPort, 33043);
  assert.deepEqual(seenArgs[0], ['pair', '192.168.1.4:37482', '123456']);
}

// 4. connectDevice default-5555 mDNS fallback
{
  const svc = new AdbService();
  svc.execAdb = async (args) => {
    if (args[0] === 'connect' && args[1] === '192.168.1.4:5555') {
      return { stdout: 'failed to connect to 192.168.1.4:5555', stderr: '', exitCode: 0 };
    }
    if (args[0] === 'connect' && args[1] === '192.168.1.4:33043') {
      return { stdout: 'connected to 192.168.1.4:33043', stderr: '', exitCode: 0 };
    }
    return { stdout: '', stderr: '', exitCode: 0 };
  };
  svc.discoverMdnsServices = async () => [
    {
      instanceName: 'adb-test',
      serviceType: '_adb-tls-connect._tcp',
      ip: '192.168.1.4',
      port: 33043,
      source: 'bonjour',
    },
  ];
  const res = await svc.connectDevice('192.168.1.4', 5555);
  assert.equal(res.success, true);
  assert.equal(res.fullAddress, '192.168.1.4:33043');
  assert.equal(res.port, 33043);
}

console.log('All AdbService pairing & mDNS tests passed.');
