const { Kafka } = require('kafkajs');

class KafkaManager {
    constructor() {
        this.kafka = new Kafka({
            clientId: 'order-service',
            brokers: ['kafka:9092']
        });

        this.producer = this.kafka.producer();
        this.consumer = this.kafka.consumer({ groupId: 'order-service-group' });
    }

    async connect() {
        await this.producer.connect();
        await this.consumer.connect();

        // Подписываемся на события
        await this.consumer.subscribe({
            topic: 'payment-responses',
            fromBeginning: true
        });
        await this.consumer.subscribe({
            topic: 'notification-responses',
            fromBeginning: true
        });

        console.log('Kafka connected and subscribed');
    }

    async sendEvent(topic, event) {
        await this.producer.send({
            topic,
            messages: [
                { value: JSON.stringify(event) }
            ]
        });
        console.log(`Event sent to ${topic}:`, event.type);
    }

    async startConsuming(handlers) {
        await this.consumer.run({
            eachMessage: async ({ topic, message }) => {
                const event = JSON.parse(message.value.toString());

                if (topic === 'payment-responses' && handlers.onPaymentResponse) {
                    await handlers.onPaymentResponse(event);
                }

                if (topic === 'notification-responses' && handlers.onNotificationResponse) {
                    await handlers.onNotificationResponse(event);
                }
            }
        });
    }
}

module.exports = new KafkaManager();