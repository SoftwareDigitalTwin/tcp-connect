const net = require('net');
const { sendTwinData } = require('./httpClient');
require('dotenv').config();

// Configuración del servidor TCP
const TCP_PORT = process.env.TCP_PORT || 8080;
const TCP_HOST = process.env.TCP_HOST || '0.0.0.0';

/**
 * Procesa la trama recibida del cliente TCP
 * @param {Buffer} data - Datos recibidos
 * @returns {Object} - Objeto con los datos procesados
 */
function processFrame(data) {
  try {
    // Convierte el buffer a string
    const frameString = data.toString('utf8').trim();

    console.log('[INFO] Trama recibida:', frameString);

    // Parsea el JSON
    let parsedData;
    try {
      parsedData = JSON.parse(frameString);
    } catch (e) {
      throw new Error('La trama debe ser un JSON válido');
    }

    // Valida campos requeridos
    if (!parsedData.idTwin && parsedData.idTwin !== 0) {
      throw new Error('Campo requerido faltante: idTwin');
    }

    if (!parsedData.sensors) {
      throw new Error('Campo requerido faltante: sensors');
    }

    if (!parsedData.unixTime && parsedData.unixTime !== 0) {
      throw new Error('Campo requerido faltante: unixTime');
    }

    if (!parsedData.idWarehouse && parsedData.idWarehouse !== 0) {
      throw new Error('Campo requerido faltante: idWarehouse');
    }

    // Valida que sensors sea un array
    if (!Array.isArray(parsedData.sensors)) {
      throw new Error('sensors debe ser un array');
    }

    // Valida que cada sensor tenga los campos requeridos
    for (let i = 0; i < parsedData.sensors.length; i++) {
      const sensor = parsedData.sensors[i];

      if (!sensor.idSensor && sensor.idSensor !== 0) {
        throw new Error(`Sensor en posición ${i}: falta el campo idSensor`);
      }

      if (!sensor.idLectureType && sensor.idLectureType !== 0) {
        throw new Error(`Sensor en posición ${i}: falta el campo idLectureType`);
      }

      if (sensor.value === undefined || sensor.value === null) {
        throw new Error(`Sensor en posición ${i}: falta el campo value`);
      }
    }

    // Valida tipos de datos
    if (typeof parsedData.idTwin !== 'number') {
      throw new Error('idTwin debe ser un número');
    }

    if (typeof parsedData.unixTime !== 'number') {
      throw new Error('unixTime debe ser un número');
    }

    if (typeof parsedData.idWarehouse !== 'number') {
      throw new Error('idWarehouse debe ser un número');
    }

    console.log('[INFO] Trama validada correctamente');
    console.log('[INFO] Twin ID:', parsedData.idTwin);
    console.log('[INFO] Warehouse ID:', parsedData.idWarehouse);
    console.log('[INFO] Sensores:', parsedData.sensors.length);
    console.log('[INFO] Unix Time:', parsedData.unixTime, '(', new Date(parsedData.unixTime * 1000).toISOString(), ')');

    return {
      success: true,
      data: parsedData
    };
  } catch (error) {
    console.error('[ERROR] Error procesando trama:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Formatea la respuesta que se enviará al cliente TCP
 * @param {number} status - 0 para éxito, 1 para error
 * @param {string} message - Mensaje opcional
 * @returns {string} - Respuesta formateada
 */
function formatResponse(status, message = '') {
  const response = {
    status,
    message: status === 0 ? 'OK' : 'ERROR',
    detail: message,
    timestamp: new Date().toISOString()
  };
  return JSON.stringify(response) + '\n';
}

/**
 * Maneja las conexiones de clientes TCP
 */
function handleConnection(socket) {
  const clientId = `${socket.remoteAddress}:${socket.remotePort}`;
  console.log(`[INFO] Cliente conectado: ${clientId}`);

  // Maneja los datos recibidos
  socket.on('data', async (data) => {
    try {
      console.log(`[INFO] Datos recibidos de ${clientId}`);

      // Procesa la trama
      const processedData = processFrame(data);

      if (!processedData.success) {
        // Si hay error en el procesamiento, responde con error
        socket.write(formatResponse(1, processedData.error));
        return;
      }

      // Envía los datos al endpoint HTTP
      console.log('[INFO] Enviando datos del twin al endpoint HTTP...');
      const httpResponse = await sendTwinData(processedData.data);

      if (httpResponse.success) {
        // Todo salió bien, responde con OK
        console.log('[SUCCESS] Datos del twin enviados correctamente');
        socket.write(formatResponse(0, 'Datos procesados y enviados correctamente'));
      } else {
        // Error al enviar al endpoint HTTP
        console.error('[ERROR] Error al enviar al endpoint HTTP:', httpResponse.error);
        socket.write(formatResponse(1, `Error en endpoint HTTP: ${httpResponse.error}`));
      }

    } catch (error) {
      console.error(`[ERROR] Error manejando datos de ${clientId}:`, error.message);
      socket.write(formatResponse(1, error.message));
    }
  });

  // Maneja errores del socket
  socket.on('error', (error) => {
    console.error(`[ERROR] Error en conexión ${clientId}:`, error.message);
  });

  // Maneja la desconexión del cliente
  socket.on('end', () => {
    console.log(`[INFO] Cliente desconectado: ${clientId}`);
  });
}

// Crea el servidor TCP
const server = net.createServer(handleConnection);

// Maneja errores del servidor
server.on('error', (error) => {
  console.error('[ERROR] Error en el servidor:', error.message);
  process.exit(1);
});

// Inicia el servidor
server.listen(TCP_PORT, TCP_HOST, () => {
  console.log('='.repeat(50));
  console.log(`[INFO] Servidor TCP iniciado`);
  console.log(`[INFO] Escuchando en ${TCP_HOST}:${TCP_PORT}`);
  console.log('='.repeat(50));
});

// Maneja el cierre graceful del servidor
process.on('SIGINT', () => {
  console.log('\n[INFO] Cerrando servidor...');
  server.close(() => {
    console.log('[INFO] Servidor cerrado correctamente');
    process.exit(0);
  });
});

process.on('SIGTERM', () => {
  console.log('\n[INFO] Cerrando servidor...');
  server.close(() => {
    console.log('[INFO] Servidor cerrado correctamente');
    process.exit(0);
  });
});
