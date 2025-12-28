// В начале файла добавь импорт:
const paymentGrpcClient = require('../grpc/paymentClient');

// В объект orderController добавь методы:

const orderController = {
    // ... существующие методы ...

    /**
     * Проверка gRPC соединения
     */
    async testGrpcConnection(req, res) {
        try {
            const result = await paymentGrpcClient.testConnection();
            res.json(result);
        } catch (error) {
            res.status(500).json({
                success: false,
                error: error.message
            });
        }
    },

    /**
     * Проверка статуса платежа через gRPC
     */
    async checkPaymentStatusGrpc(req, res) {
        try {
            const { paymentId } = req.params;

            if (!paymentId) {
                return res.status(400).json({
                    error: 'Payment ID is required'
                });
            }

            console.log(`🔍 Checking payment status via gRPC: ${paymentId}`);

            const status = await paymentGrpcClient.getPaymentStatus(paymentId);

            res.json({
                success: true,
                method: 'gRPC',
                payment: status,
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            console.error('❌ gRPC payment status check failed:', error);
            res.status(500).json({
                success: false,
                error: error.message,
                fallback: 'Try using the async Kafka flow instead'
            });
        }
    },

    /**
     * Синхронная обработка платежа через gRPC
     */
    async processPaymentGrpc(req, res) {
        try {
            const { orderId, userId, amount, currency, paymentMethod } = req.body;

            if (!orderId || !userId || !amount) {
                return res.status(400).json({
                    error: 'Missing required fields: orderId, userId, amount'
                });
            }

            console.log(`💳 Processing payment via gRPC for order: ${orderId}`);

            const paymentResult = await paymentGrpcClient.processPayment({
                orderId,
                userId,
                amount,
                currency,
                paymentMethod
            });

            res.json({
                success: true,
                method: 'gRPC (synchronous)',
                payment: paymentResult,
                timestamp: new Date().toISOString(),
                note: 'Payment processed synchronously via gRPC'
            });

        } catch (error) {
            console.error('❌ gRPC payment processing failed:', error);
            res.status(500).json({
                success: false,
                error: error.message,
                suggestion: 'Use the async Kafka flow for better reliability'
            });
        }
    }
};