const { Order, OrderSaga } = require('../models');
const sagaOrchestrator = require('../saga/sagaOrchestrator');
const paymentGrpcClient = require('../grpc/paymentClient');

const orderController = {
    /**
     * Создание нового заказа с запуском Saga
     */
    async createOrder(req, res) {
        try {
            // Валидация входных данных
            const { userId, items, totalAmount, shippingAddress } = req.body;

            if (!userId || !items || !totalAmount) {
                return res.status(400).json({
                    error: 'Missing required fields: userId, items, totalAmount'
                });
            }

            // Проверка суммы
            const calculatedTotal = items.reduce((sum, item) =>
                sum + (item.price * item.quantity), 0);

            if (Math.abs(calculatedTotal - totalAmount) > 0.01) {
                return res.status(400).json({
                    error: 'Total amount does not match items total'
                });
            }

            // Создаем заказ
            const order = new Order({
                userId,
                items,
                totalAmount,
                shippingAddress: shippingAddress || {},
                status: 'PENDING'
            });

            await order.save();

            // Запускаем Saga
            const sagaId = await sagaOrchestrator.createOrderSaga(order);

            res.status(201).json({
                success: true,
                orderId: order._id,
                sagaId,
                message: 'Order created. Processing payment via Saga...',
                status: 'PROCESSING',
                nextStep: 'PAYMENT_PROCESSING'
            });

        } catch (error) {
            console.error('❌ Error creating order:', error);
            res.status(500).json({
                error: error.message || 'Internal server error'
            });
        }
    },

    /**
     * Получение статуса заказа
     */
    async getOrderStatus(req, res) {
        try {
            const order = await Order.findById(req.params.id);

            if (!order) {
                return res.status(404).json({ error: 'Order not found' });
            }

            let sagaStatus = null;
            if (order.sagaId) {
                sagaStatus = await sagaOrchestrator.getSagaStatus(order.sagaId);
            }

            res.json({
                order,
                saga: sagaStatus
            });

        } catch (error) {
            console.error('❌ Error getting order status:', error);
            res.status(500).json({ error: error.message });
        }
    },

    /**
     * Отмена заказа
     */
    async cancelOrder(req, res) {
        try {
            const order = await Order.findById(req.params.id);

            if (!order) {
                return res.status(404).json({ error: 'Order not found' });
            }

            // Проверяем, можно ли отменить заказ
            if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
                return res.status(400).json({
                    error: `Order is already ${order.status.toLowerCase()}`
                });
            }

            // Если есть sagaId, запускаем компенсацию через Saga
            if (order.sagaId && (order.status === 'PENDING' || order.status === 'PROCESSING')) {
                await sagaOrchestrator.initiateCompensation(
                    order.sagaId,
                    'MANUAL_CANCELLATION',
                    'Cancelled by user request'
                );

                return res.json({
                    success: true,
                    message: 'Order cancellation initiated via Saga',
                    sagaId: order.sagaId
                });
            }

            // Простая отмена (если нет Saga)
            order.status = 'CANCELLED';
            await order.save();

            res.json({
                success: true,
                message: 'Order cancelled successfully'
            });

        } catch (error) {
            console.error('❌ Error cancelling order:', error);
            res.status(500).json({ error: error.message });
        }
    },

    /**
     * Получение заказов пользователя
     */
    async getOrdersByUser(req, res) {
        try {
            const orders = await Order.find({ userId: req.params.userId })
                .sort({ createdAt: -1 })
                .limit(50);

            res.json(orders);

        } catch (error) {
            console.error('❌ Error getting user orders:', error);
            res.status(500).json({ error: error.message });
        }
    },

    /**
     * Получение статуса Saga
     */
    async getSagaStatus(req, res) {
        try {
            const sagaStatus = await sagaOrchestrator.getSagaStatus(req.params.sagaId);

            if (!sagaStatus) {
                return res.status(404).json({ error: 'Saga not found' });
            }

            res.json(sagaStatus);

        } catch (error) {
            console.error('❌ Error getting saga status:', error);
            res.status(500).json({ error: error.message });
        }
    },

    /**
     * Получение всех саг (для администрирования)
     */
    async getAllSagas(req, res) {
        try {
            const limit = parseInt(req.query.limit) || 20;
            const skip = parseInt(req.query.skip) || 0;

            const sagas = await OrderSaga.find()
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate('orderId', 'userId totalAmount status')
                .lean();

            const total = await OrderSaga.countDocuments();

            res.json({
                sagas,
                pagination: {
                    total,
                    limit,
                    skip,
                    hasMore: total > skip + limit
                }
            });

        } catch (error) {
            console.error('❌ Error getting all sagas:', error);
            res.status(500).json({ error: error.message });
        }
    },

    async checkPaymentStatus(req, res) {
        try {
            const { paymentId } = req.params;

            if (!paymentId) {
                return res.status(400).json({ error: 'Payment ID is required' });
            }

            console.log(`🔍 Checking payment status via gRPC for: ${paymentId}`);

            // Проверяем соединение с gRPC сервером
            const isConnected = await paymentGrpcClient.checkConnection();

            if (!isConnected) {
                return res.status(503).json({
                    error: 'Payment service unavailable via gRPC',
                    fallback: 'Try using Kafka flow instead'
                });
            }

            // Вызываем gRPC метод
            const paymentStatus = await paymentGrpcClient.getPaymentStatus(paymentId);

            res.json({
                success: true,
                method: 'gRPC',
                payment: paymentStatus,
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            console.error('❌ gRPC payment status check failed:', error);
            res.status(500).json({
                error: error.message || 'Failed to check payment status',
                details: 'gRPC call failed'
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

            // Проверяем соединение
            const isConnected = await paymentGrpcClient.checkConnection();

            if (!isConnected) {
                return res.status(503).json({
                    error: 'Payment service unavailable',
                    suggestion: 'Use async Kafka flow instead'
                });
            }

            // Вызываем gRPC метод
            const paymentResult = await paymentGrpcClient.processPayment({
                orderId,
                userId,
                amount,
                currency,
                paymentMethod
            });

            res.json({
                success: true,
                method: 'gRPC (sync)',
                payment: paymentResult,
                timestamp: new Date().toISOString(),
                note: 'Payment processed synchronously via gRPC'
            });

        } catch (error) {
            console.error('❌ gRPC payment processing failed:', error);
            res.status(500).json({
                error: error.message || 'Payment processing failed',
                details: 'gRPC synchronous call failed'
            });
        }
    },
    async testGrpcConnection(req, res) {
        try {
            console.log('🔗 Testing gRPC connection to payment-service...');

            // Проверяем, инициализирован ли gRPC клиент
            const paymentGrpcClient = require('../grpc/paymentClient');
            const result = await paymentGrpcClient.testConnection();

            res.json({
                success: true,
                service: 'order-service',
                target: 'payment-service:50051',
                connected: result.success || false,
                message: result.message || 'Connection test completed',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            console.error('❌ gRPC connection test failed:', error);
            res.status(500).json({
                success: false,
                error: error.message,
                details: 'gRPC connection test failed'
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

            const paymentGrpcClient = require('../grpc/paymentClient');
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
                fallback: 'Try using the async Kafka flow instead',
                timestamp: new Date().toISOString()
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

            const paymentGrpcClient = require('../grpc/paymentClient');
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

module.exports = orderController;