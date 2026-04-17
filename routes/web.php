<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ServerController;
use App\Http\Controllers\ChannelController;
use App\Http\Controllers\MessageController;

Route::get('/', function () {
    $host = env('SIGNALING_HOST', 'localhost');
    $port = env('SIGNALING_PORT', '6001');

    return view('app', [
        'signalUrl' => sprintf('ws://%s:%s', $host, $port),
        'defaultRoom' => env('DEFAULT_ROOM', 'general'),
    ]);
});

Route::prefix('api')->group(function () {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/user', [AuthController::class, 'user'])->middleware('auth');

    Route::middleware('auth')->group(function () {
        Route::get('/servers', [ServerController::class, 'index']);
        Route::post('/servers', [ServerController::class, 'store']);
        
        Route::get('/servers/{server}/channels', [ChannelController::class, 'index']);
        Route::post('/servers/{server}/channels', [ChannelController::class, 'store']);

        Route::get('/channels/{channel}/messages', [MessageController::class, 'index']);
        Route::post('/channels/{channel}/messages', [MessageController::class, 'store']);
    });
});
