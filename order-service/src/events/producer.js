const { Kafka } = require('kafkajs');

class KafkaProducer {
    constructor() {
        this.kafka = null;
        this.producer = null;
        this.isConnected = false;
    }

    async initialize() {
        try {
            console.log('🔄 Initializing Kafka Producer...');

            this.kafka = new Kafka({
                clientId: 'order-service',
                brokers: ['kafka:9092'],
                retry: {
                    initialRetryTime: 100,
                    retries: 8
                }
            });

            this.producer = this.kafka.producer();
            await this.producer.connect();
            this.isConnected = true;

            console.log('✅ Kafka Producer connected successfully');

            // Обработка ошибок подключения
            this.producer.on('producer.disconnect', async () => {
                console.warn('⚠️ Kafka Producer disconnected, attempting to reconnect...');
                this.isConnected = false;
                setTimeout(() => this.initialize(), 5000);
            });

        } catch (error) {
            console.error('❌ Failed to initialize Kafka Producer:', error.message);
            console.log('🔄 Retrying in 5 seconds...');
            setTimeout(() => this.initialize(), 5000);
        }
    }

    async sendEvent(topic, event) {
        if (!this.isConnected) {
            console.warn(`⚠️ Kafka not connected, skipping event: ${event.type}`);
            return false;
        }

        try {
            await this.producer.send({
                topic,
                messages: [
                    {
                        key: event.sagaId || 'default-key',
                        value: JSON.stringify(event),
                        headers: {
                            'event-type': event.type,
                            'timestamp': new Date().toISOString()
                        }
                    }
                ]
            });

            console.log(`📤 Event sent to ${topic}: ${event.type} (saga: ${event.sagaId || 'N/A'})`);
            return true;

        } catch (error) {
            console.error(`❌ Error sending event to ${topic}:`, error.message);

            // Попытка переподключения при ошибке
            if (error.message.includes('Not connected') || error.message.includes('disconnected')) {
                this.isConnected = false;
                setTimeout(() => this.initialize(), 3000);
            }

            return false;
        }
    }

    async disconnect() {
        if (this.producer) {
            await this.producer.disconnect();
            this.isConnected = false;
            console.log('✅ Kafka Producer disconnected');
        }
    }
}

// Экспортируем singleton
const producerInstance = new KafkaProducer();
module.exports = producerInstance;