const net = require('net');

// Configuración del cliente
const TCP_PORT = process.env.TCP_PORT || 8080;
const TCP_HOST = process.env.TCP_HOST || 'localhost';

/**
 * Cliente TCP de prueba para enviar tramas al servidor
 */
function testTcpClient() {
  console.log('='.repeat(50));
  console.log('[TEST] Iniciando cliente TCP de prueba');
  console.log(`[TEST] Conectando a ${TCP_HOST}:${TCP_PORT}`);
  console.log('='.repeat(50));

  // Crea el socket cliente
  const client = net.createConnection({ port: TCP_PORT, host: TCP_HOST }, () => {
    console.log('[TEST] Conectado al servidor');

    // Formato exacto como viene del hardware
    const testData = {
      idTwin: 205,
      sensors: [
        {
          idSensor: 3,
          idLectureType: 1,
          value: "21.22"
        },
        {
          idSensor: 4,
          idLectureType: 2,
          value: "76.02"
        },
        {
          idSensor: 5,
          idLectureType: 3,
          value: "3116.00"
        }
      ],
      unixTime: Math.floor(Date.now() / 1000), // Timestamp Unix en segundos
      idWarehouse: 24
    };

    console.log('[TEST] Enviando datos del twin:');
    console.log(JSON.stringify(testData, null, 2));
    client.write(JSON.stringify(testData));
  });

  // Recibe la respuesta del servidor
  client.on('data', (data) => {
    console.log('[TEST] Respuesta recibida del servidor:');
    console.log(data.toString());

    // Cierra la conexión después de recibir la respuesta
    client.end();
  });

  // Maneja el cierre de la conexión
  client.on('end', () => {
    console.log('[TEST] Desconectado del servidor');
    console.log('='.repeat(50));
  });

  // Maneja errores
  client.on('error', (error) => {
    console.error('[TEST] Error en cliente:', error.message);
    console.log('='.repeat(50));
    console.log('[TEST] Verifica que el servidor esté ejecutándose:');
    console.log('[TEST] npm start');
    console.log('='.repeat(50));
  });
}

// Permite enviar datos personalizados desde la línea de comandos
if (process.argv.length > 2) {
  // Si se pasa un argumento, úsalo como datos a enviar
  const customData = process.argv.slice(2).join(' ');

  const client = net.createConnection({ port: TCP_PORT, host: TCP_HOST }, () => {
    console.log('[TEST] Enviando datos personalizados:', customData);
    client.write(customData);
  });

  client.on('data', (data) => {
    console.log('[TEST] Respuesta:', data.toString());
    client.end();
  });

  client.on('error', (error) => {
    console.error('[TEST] Error:', error.message);
  });
} else {
  // Si no se pasan argumentos, ejecuta el test por defecto
  testTcpClient();
}
