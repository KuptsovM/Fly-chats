<?php

namespace App\Http\Controllers;

use App\Models\Server;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class ServerController extends Controller
{
    public function index()
    {
        return response()->json(Auth::user()->servers()->with('channels')->get());
    }

    public function store(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
        ]);

        $server = Server::create([
            'name' => $request->name,
            'owner_id' => Auth::id(),
        ]);

        // Attach user to server
        $server->users()->attach(Auth::id());

        // Create default channels
        $server->channels()->create(['name' => 'general', 'type' => 'text']);
        $server->channels()->create(['name' => 'General Voice', 'type' => 'voice']);

        return response()->json($server->load('channels'), 201);
    }
}
